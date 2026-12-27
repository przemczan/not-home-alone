package com.nothomealone.shoppinglist.data

import com.nothomealone.shoppinglist.offline.OutboxEntity
import kotlin.time.Instant

/** Where one of the member's changes stands, as the lists show it ([shownList]). */
enum class OverlayState {
    /** Waits in the outbox, as offline or with the server unreachable: shown as made, dashed with the clock. */
    Waiting,

    /**
     * A tick or untick being sent now: the item stays as the server has it, a spinner in its checkbox, and moves
     * once the list loads again with it, so it moves once.
     */
    Saving,

    /** Sent, kept until the list loads again with it, so the item never shows as it was meanwhile: shown as made. */
    Sent,
}

/** One of the member's changes on top of the server's list. */
data class OverlayChange(
    val entry: OutboxEntity,
    val state: OverlayState,
)

/**
 * The list with the member's changes applied, in the order they were made (live-updates 0007, as the web's
 * overlay): an add makes a new item unless the server already has it, a tick or untick sets who bought it,
 * and an edit changes its fields; a tick or untick [OverlayState.Saving] only marks its item. The server's
 * order stays for its items: not bought first, then bought; an item added here comes after the server's
 * unbought items, one unticked here after those the server has to buy, and one ticked here first among the
 * bought, last ticked first. The list's counts follow the changes too, as the server's would.
 */
fun shownList(
    details: ListDetails,
    changes: List<OverlayChange>,
): ShownList {
    val fromServer = details.items.associateBy { it.id }
    val shown = LinkedHashMap<String, ShownItem>()
    details.items.forEach { shown[it.id] = ShownItem(it, waiting = false) }
    changes
        .filter { it.entry.listId == details.list.id }
        .forEach { change -> applyChange(shown, change) }

    val items =
        shown.values
            .mapIndexed { position, item -> Placed(item, position, placeOf(item.item, fromServer[item.item.id])) }
            .sortedWith(compareBy<Placed> { it.place }.thenComparator(::byTickTime).thenBy { it.position })
            .map { it.shown }
    return ShownList(list = details.list.withCountsOf(items.map { it.item }, details.items), items = items)
}

private fun applyChange(
    shown: MutableMap<String, ShownItem>,
    change: OverlayChange,
) {
    val entry = change.entry
    val current = shown[entry.itemId]
    if (entry.outboxKind == OutboxKind.Add) {
        if (current == null) shown[entry.itemId] = ShownItem(addedItem(entry), waiting = change.state == OverlayState.Waiting)
        return
    }
    if (current == null) return
    val next = changed(current.item, entry) ?: return
    shown[entry.itemId] =
        when (change.state) {
            OverlayState.Waiting -> current.copy(item = next, waiting = true)
            OverlayState.Saving -> current.copy(saving = true)
            OverlayState.Sent -> current.copy(item = next)
        }
}

private fun addedItem(entry: OutboxEntity): ShoppingItem {
    val fields = entry.newItem()
    return ShoppingItem(
        id = entry.itemId,
        name = fields.name.trim(),
        quantity = fields.quantity ?: DEFAULT_QUANTITY,
        unit = fields.unit,
        category = fields.category ?: Category.Default,
        note = keptNote(fields.note),
        addedBy = entry.memberId,
        addedAt = Instant.fromEpochMilliseconds(entry.createdAt),
        boughtBy = null,
        boughtAt = null,
    )
}

/** The item after one waiting change, as the server would make it; null when it alters nothing. */
private fun changed(
    item: ShoppingItem,
    entry: OutboxEntity,
): ShoppingItem? =
    when (entry.outboxKind) {
        OutboxKind.Edit -> {
            edited(item, entry.changes())
        }

        // A tick on a bought item keeps the first buyer and time.
        OutboxKind.Tick -> {
            if (item.bought) {
                null
            } else {
                item.copy(
                    boughtBy = entry.memberId,
                    boughtAt = Instant.fromEpochMilliseconds(entry.createdAt),
                    madeThrough = item.madeThrough.changedDirectly(),
                )
            }
        }

        OutboxKind.Untick -> {
            if (item.bought) {
                item.copy(boughtBy = null, boughtAt = null, madeThrough = item.madeThrough.changedDirectly())
            } else {
                null
            }
        }

        OutboxKind.Add -> {
            null
        }
    }

private fun edited(
    item: ShoppingItem,
    changes: ItemChanges,
): ShoppingItem =
    item.copy(
        name = changes.name.or(item.name).trim(),
        quantity = changes.quantity.or(item.quantity),
        unit = changes.unit.or(item.unit),
        category = changes.category.or(item.category),
        note = if (changes.note is FieldChange.Set) keptNote(changes.note.value) else item.note,
        madeThrough = item.madeThrough.changedDirectly(),
    )

/** A note as the server keeps it: trimmed, and none once empty. */
private fun keptNote(note: String?): String? = note?.trim()?.ifEmpty { null }

private class Placed(
    val shown: ShownItem,
    val position: Int,
    val place: Int,
)

// Where the items go, first to last; the server's own order holds within each place.
private const val TO_BUY = 0

/** Unticked here: after those the server has to buy. */
private const val UNTICKED_HERE = 1

/** Added here: after the server's unbought items, in the order they were added. */
private const val ADDED_HERE = 2

/** Ticked here: first among the bought, which are last bought first. */
private const val TICKED_HERE = 3
private const val BOUGHT = 4

private fun placeOf(
    item: ShoppingItem,
    fromServer: ShoppingItem?,
): Int {
    val boughtOnServer = fromServer?.bought == true
    return when {
        !item.bought && fromServer == null -> ADDED_HERE
        !item.bought -> if (boughtOnServer) UNTICKED_HERE else TO_BUY
        else -> if (boughtOnServer) BOUGHT else TICKED_HERE
    }
}

/** Among the items ticked here, the last ticked first; the others keep their order. */
private fun byTickTime(
    a: Placed,
    b: Placed,
): Int {
    if (a.place != TICKED_HERE) return 0
    return compareValues(b.shown.item.boughtAt, a.shown.item.boughtAt)
}

private fun ShoppingList.withCountsOf(
    shown: List<ShoppingItem>,
    fromServer: List<ShoppingItem>,
): ShoppingList {
    val openHere = shown.count { !it.bought }
    val openOnServer = fromServer.count { !it.bought }
    val boughtHere = shown.size - openHere
    val boughtOnServer = fromServer.size - openOnServer
    return copy(
        openItemCount = openItemCount + openHere - openOnServer,
        boughtItemCount = boughtItemCount + boughtHere - boughtOnServer,
    )
}
