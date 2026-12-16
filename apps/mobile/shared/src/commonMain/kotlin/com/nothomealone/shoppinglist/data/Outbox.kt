package com.nothomealone.shoppinglist.data

import com.nothomealone.api.models.AddShoppingItemRequest
import com.nothomealone.auth.QueuedChangesCounter
import com.nothomealone.auth.SessionState
import com.nothomealone.shoppinglist.offline.OutboxDao
import com.nothomealone.shoppinglist.offline.OutboxEntity
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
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

/**
 * The signed-in member's changes to items, kept on the phone until sent (live-updates 0007): every add,
 * tick, untick and edit goes in here, online or not, and shows at once through [shownList]. The
 * [OutboxSender] sends them in order. Each has a UUID made on the phone, sent as its `Idempotency-Key`; an
 * add's is the new item's id too, as the server knows a repeated add by the item's id.
 */
class Outbox(
    private val dao: OutboxDao,
    private val session: StateFlow<SessionState>,
    private val clock: Clock = Clock.System,
) : QueuedChangesCounter {
    private val enqueuedFlow = MutableSharedFlow<Unit>(extraBufferCapacity = 1)

    /** Fires each time a change is put in, so the sender sends it at once. */
    val enqueued: SharedFlow<Unit> = enqueuedFlow.asSharedFlow()

    /** The signed-in member's waiting changes, oldest first; none while signed out. */
    @OptIn(ExperimentalCoroutinesApi::class)
    val pending: Flow<List<OutboxEntity>> =
        session
            .map { memberIdOf(it) }
            .distinctUntilChanged()
            .flatMapLatest { memberId -> if (memberId == null) flowOf(emptyList()) else dao.observe(memberId) }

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

    /** Puts in a tick of [item] as bought, or an untick. */
    suspend fun setBought(
        listId: String,
        item: ShoppingItem,
        bought: Boolean,
    ) {
        val kind = if (bought) OutboxKind.Tick else OutboxKind.Untick
        put(entry(kind, newChangeId(), listId, item.id, item.name, payload = null))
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
