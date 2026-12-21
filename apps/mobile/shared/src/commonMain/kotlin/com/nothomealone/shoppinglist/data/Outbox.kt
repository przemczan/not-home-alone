package com.nothomealone.shoppinglist.data

import com.nothomealone.api.models.AddShoppingItemRequest
import com.nothomealone.auth.QueuedChangesCounter
import com.nothomealone.auth.SessionState
import com.nothomealone.shoppinglist.offline.OutboxDao
import com.nothomealone.shoppinglist.offline.OutboxEntity
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.getAndUpdate
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.time.Clock
import kotlin.uuid.Uuid

/** What an outbox change does to its item, by [OutboxEntity.kind]. */
enum class OutboxKind(
    val key: String,
) {
    Add("add"),
    Tick("tick"),
    Untick("untick"),
    Edit("edit"),
    ;

    companion object {
        fun of(key: String): OutboxKind = entries.first { it.key == key }
    }
}

val OutboxEntity.outboxKind: OutboxKind get() = OutboxKind.of(kind)

/** The member's changes as the lists show them, and how many applied changes the outbox forgot: see [Outbox.shownChanges]. */
data class ShownChanges(
    val changes: List<OverlayChange>,
    /**
     * How many applied changes were taken off [changes] so far. A list loaded before the last of them was
     * applied (its [LoadedList.appliedCount] is lower) shows the item as before, so it waits for the next load.
     */
    val forgotten: Long,
)

private data class SentChanges(
    val entries: List<OutboxEntity> = emptyList(),
    val applied: Long = 0,
    val forgotten: Long = 0,
)

/**
 * The signed-in member's changes to items, kept on the phone until sent (live-updates 0007): every add,
 * tick, untick and edit goes in here, online or not, and shows at once through [shownList]. The
 * [OutboxSender] sends them in order. Each has a UUID made on the phone, sent as its `Idempotency-Key`; an
 * add's is the new item's id too, as the server knows a repeated add by the item's id.
 *
 * A sent change keeps showing until its list loads again with it, and a tick or untick put in online shows
 * as being saved rather than made ([OverlayState]), so an item moves once, when the server has it, rather
 * than as the change, then as the list still had it, then as the server has it.
 */
class Outbox(
    private val dao: OutboxDao,
    private val session: StateFlow<SessionState>,
    private val clock: Clock = Clock.System,
) : QueuedChangesCounter {
    private val enqueuedFlow = MutableSharedFlow<Unit>(extraBufferCapacity = 1)

    /** The ticks and unticks being saved, by change id. */
    private val savingChangeIds = MutableStateFlow<Set<String>>(emptySet())

    /** The changes sent since the lists last loaded again after a pass, and how many were sent, and forgotten, so far. */
    private val sent = MutableStateFlow(SentChanges())

    /** Fires each time a change is put in, so the sender sends it at once. */
    val enqueued: SharedFlow<Unit> = enqueuedFlow.asSharedFlow()

    /** The signed-in member's waiting changes, oldest first; none while signed out. */
    @OptIn(ExperimentalCoroutinesApi::class)
    val pending: Flow<List<OutboxEntity>> =
        session
            .map { memberIdOf(it) }
            .distinctUntilChanged()
            .flatMapLatest { memberId -> if (memberId == null) flowOf(emptyList()) else dao.observe(memberId) }

    /** The member's changes as the lists show them ([shownList]): those sent but not yet loaded back, then those waiting. */
    val shownChanges: Flow<ShownChanges> =
        combine(pending, sent, savingChangeIds) { waiting, sentChanges, saving ->
            val memberId = memberIdOf(session.value)
            val sentSequences = sentChanges.entries.map { it.sequence }.toSet()
            val changes =
                (sentChanges.entries.filter { it.memberId == memberId } + waiting.filter { it.sequence !in sentSequences })
                    .sortedBy { it.sequence }
                    .map { entry ->
                        val state =
                            when {
                                entry.changeId in saving -> OverlayState.Saving
                                entry.sequence in sentSequences -> OverlayState.Sent
                                else -> OverlayState.Waiting
                            }
                        OverlayChange(entry, state)
                    }
            ShownChanges(changes, sentChanges.forgotten)
        }.distinctUntilChanged()

    /** [shownChanges] without the count of those sent and forgotten. */
    val shown: Flow<List<OverlayChange>> = shownChanges.map { it.changes }.distinctUntilChanged()

    /** How many of the member's changes wait to be sent. */
    val count: Flow<Int> = pending.map { it.size }.distinctUntilChanged()

    /** The changes the server didn't apply, or too old to send, for the notice until dismissed (design 6.8). */
    val dropped: Flow<List<DroppedChange>> =
        dao.observeDropped().map { changes -> changes.map { DroppedChange(it.changeId, it.itemName) } }

    suspend fun dismissDropped() = dao.dismissDropped()

    override suspend fun queuedChanges(): Int = dao.count()

    /** The signed-in member's waiting changes now, oldest first. */
    suspend fun entries(): List<OutboxEntity> = memberIdOf(session.value)?.let { dao.entries(it) }.orEmpty()

    /** Puts in an add of [item] to [listId]; answers the new item's id. */
    suspend fun add(
        listId: String,
        item: NewItem,
    ): String {
        val changeId = newChangeId()
        put(entry(OutboxKind.Add, changeId, listId, itemId = changeId, item.name, OfflineJson.encodeToString(item.toRequest(changeId))))
        return changeId
    }

    /**
     * Puts in a tick of [item] as bought, or an untick. [online], it is sent at once, so it shows as being saved
     * until then; offline it shows as made, waiting.
     */
    suspend fun setBought(
        listId: String,
        item: ShoppingItem,
        bought: Boolean,
        online: Boolean = false,
    ) {
        val kind = if (bought) OutboxKind.Tick else OutboxKind.Untick
        val entry = entry(kind, newChangeId(), listId, item.id, item.name, payload = null)
        // Before it is put in, so it never shows as made first.
        if (online) savingChangeIds.update { it + entry.changeId }
        put(entry)
    }

    /** Puts in an edit of [item]; nothing when [changes] change nothing. */
    suspend fun edit(
        listId: String,
        item: ShoppingItem,
        changes: ItemChanges,
    ) {
        if (changes.isEmpty) return
        val name = changes.name.or(item.name)
        put(entry(OutboxKind.Edit, newChangeId(), listId, item.id, name, changes.toPayload().toString()))
    }

    /** How many changes were applied so far: a load that starts now holds them all ([ShownChanges.forgotten]). */
    internal val appliedCount: Long get() = sent.value.applied

    /** [entry] was applied: it keeps showing until [forgetSent], once its list has loaded again. */
    internal fun markSent(entry: OutboxEntity) = sent.update { it.copy(entries = it.entries + entry, applied = it.applied + 1) }

    /** The lists the changes sent since [forgetSent] are on. */
    internal fun sentListIds(): Set<String> = sent.value.entries.mapTo(mutableSetOf()) { it.listId }

    /** The lists loaded again with what was sent: those changes come off them. */
    internal fun forgetSent() {
        val before = sent.getAndUpdate { it.copy(entries = emptyList(), forgotten = it.applied) }
        savingChangeIds.update { saving -> saving - before.entries.mapTo(mutableSetOf()) { it.changeId } }
    }

    /** The change [changeId] was dropped: it shows as being saved no more. */
    internal fun stopSaving(changeId: String) = savingChangeIds.update { it - changeId }

    /** A pass left changes unsent: the ticks and unticks being saved show as made instead, waiting or sent. */
    internal fun stopSavingAll() {
        savingChangeIds.value = emptySet()
    }

    private suspend fun put(entry: OutboxEntity) {
        dao.insert(listOf(entry))
        enqueuedFlow.tryEmit(Unit)
    }

    private fun entry(
        kind: OutboxKind,
        changeId: String,
        listId: String,
        itemId: String,
        itemName: String,
        payload: String?,
    ): OutboxEntity =
        OutboxEntity(
            changeId = changeId,
            kind = kind.key,
            listId = listId,
            itemId = itemId,
            itemName = itemName,
            memberId = memberIdOf(session.value) ?: throw IllegalStateException("Only a signed-in member changes a list"),
            createdAt = clock.now().toEpochMilliseconds(),
            payload = payload,
        )

    private fun memberIdOf(state: SessionState): String? = (state as? SessionState.SignedIn)?.member?.id

    private fun newChangeId(): String = Uuid.random().toString()
}

internal val OfflineJson: Json = Json { ignoreUnknownKeys = true }

/** The add route's body for [this], with [id] as the new item's. */
internal fun NewItem.toRequest(id: String): AddShoppingItemRequest =
    AddShoppingItemRequest(
        name = name,
        id = id,
        quantity = quantity,
        unit = unit?.let { unit -> AddShoppingItemRequest.Unit.entries.first { it.value == unit.key } },
        category = category?.let { category -> AddShoppingItemRequest.Category.entries.first { it.value == category.key } },
        note = note,
    )

/** An add's new item, read back from its payload. */
internal fun OutboxEntity.newItem(): NewItem {
    val request = OfflineJson.decodeFromString<AddShoppingItemRequest>(checkNotNull(payload) { "An add has its fields" })
    return NewItem(
        name = request.name,
        quantity = request.quantity,
        unit = request.unit?.let { ItemUnit.of(it.value) },
        category = request.category?.let { Category.of(it.value) },
        note = request.note,
    )
}

/** The edit route's body: the changed fields only, a cleared unit or note as an explicit null. */
internal fun ItemChanges.toPayload(): JsonObject =
    buildJsonObject {
        (name as? FieldChange.Set)?.let { put("name", JsonPrimitive(it.value)) }
        (quantity as? FieldChange.Set)?.let { put("quantity", JsonPrimitive(it.value)) }
        (unit as? FieldChange.Set)?.let { put("unit", it.value?.key?.let(::JsonPrimitive) ?: JsonNull) }
        (category as? FieldChange.Set)?.let { put("category", JsonPrimitive(it.value.key)) }
        (note as? FieldChange.Set)?.let { put("note", it.value?.let(::JsonPrimitive) ?: JsonNull) }
    }

/** An edit's changes, read back from its payload. */
internal fun OutboxEntity.changes(): ItemChanges {
    val fields = OfflineJson.parseToJsonElement(checkNotNull(payload) { "An edit has its fields" }).jsonObject
    return ItemChanges(
        name = fields.change("name") { it.jsonPrimitive.content },
        quantity = fields.change("quantity") { it.jsonPrimitive.double },
        unit = fields.change("unit") { ItemUnit.of(it.nullableContent()) },
        category = fields.change("category") { Category.of(it.jsonPrimitive.content) },
        note = fields.change("note") { it.nullableContent() },
    )
}

private fun <T> JsonObject.change(
    key: String,
    read: (JsonElement) -> T,
): FieldChange<T> = get(key)?.let { FieldChange.Set(read(it)) } ?: FieldChange.Unchanged

private fun JsonElement.nullableContent(): String? = if (this is JsonNull) null else jsonPrimitive.content
