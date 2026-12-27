package com.nothomealone.shoppinglist

import com.nothomealone.madethrough.MadeThrough
import com.nothomealone.madethrough.ThroughConnection
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.FieldChange
import com.nothomealone.shoppinglist.data.ItemChanges
import com.nothomealone.shoppinglist.data.ItemUnit
import com.nothomealone.shoppinglist.data.ListDetails
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.data.OfflineJson
import com.nothomealone.shoppinglist.data.OutboxKind
import com.nothomealone.shoppinglist.data.OverlayChange
import com.nothomealone.shoppinglist.data.OverlayState
import com.nothomealone.shoppinglist.data.ShoppingItem
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.data.ShownList
import com.nothomealone.shoppinglist.data.shownList
import com.nothomealone.shoppinglist.data.toPayload
import com.nothomealone.shoppinglist.data.toRequest
import com.nothomealone.shoppinglist.offline.OutboxEntity
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

class OverlayTest {
    private val list =
        ShoppingList(
            id = "l1",
            name = "Weekly shop",
            ownerId = "m1",
            createdAt = Instant.parse("2026-12-01T10:00:00Z"),
            openItemCount = 2,
            boughtItemCount = 2,
            isPrivate = false,
            archivedAt = null,
            pinned = false,
        )

    private fun item(
        id: String,
        boughtAt: String? = null,
    ) = ShoppingItem(
        id = id,
        name = id,
        quantity = 1.0,
        unit = null,
        category = Category.Other,
        note = null,
        addedBy = "m2",
        addedAt = Instant.parse("2026-12-10T10:00:00Z"),
        boughtBy = boughtAt?.let { "m2" },
        boughtAt = boughtAt?.let(Instant::parse),
    )

    // The server's order: not bought first, then bought, last bought first.
    private val details =
        ListDetails(
            list,
            listOf(item("a"), item("b"), item("c", "2026-12-12T10:00:00Z"), item("d", "2026-12-11T10:00:00Z")),
        )

    private var sequence = 0L

    private fun entry(
        kind: OutboxKind,
        itemId: String,
        at: String = "2026-12-16T10:00:00Z",
        payload: String? = null,
        listId: String = "l1",
    ) = OutboxEntity(
        sequence = ++sequence,
        changeId = "c$sequence",
        kind = kind.key,
        listId = listId,
        itemId = itemId,
        itemName = itemId,
        memberId = "m1",
        createdAt = Instant.parse(at).toEpochMilliseconds(),
        payload = payload,
    )

    private fun add(
        id: String,
        item: NewItem,
    ) = entry(OutboxKind.Add, id, payload = OfflineJson.encodeToString(item.toRequest(id)))

    /** [details] with [waiting] in the outbox, as offline. */
    private fun shownWaiting(
        details: ListDetails,
        waiting: List<OutboxEntity>,
    ): ShownList = shownList(details, waiting.map { OverlayChange(it, OverlayState.Waiting) })

    @Test
    fun withNothingWaitingTheListIsTheServers() {
        val shown = shownWaiting(details, emptyList())

        assertEquals(listOf("a", "b", "c", "d"), shown.items.map { it.item.id })
        assertEquals(false, shown.items.any { it.waiting })
        assertEquals(list, shown.list)
    }

    @Test
    fun anAddComesAfterTheServersUnboughtItemsWithItsDefaults() {
        val shown = shownWaiting(details, listOf(add("n1", NewItem("  Bread ", note = " "))))

        assertEquals(listOf("a", "b", "n1", "c", "d"), shown.items.map { it.item.id })
        val bread = shown.items[2]
        assertEquals(true, bread.waiting)
        assertEquals("Bread", bread.item.name)
        assertEquals(1.0, bread.item.quantity)
        assertEquals(Category.Other, bread.item.category)
        assertEquals(null, bread.item.note)
        assertEquals("m1", bread.item.addedBy)
        assertEquals(3, shown.list.openItemCount)
    }

    @Test
    fun anAddTheServerAlreadyHasAddsNothing() {
        val shown = shownWaiting(details, listOf(add("a", NewItem("Again"))))

        assertEquals(listOf("a", "b", "c", "d"), shown.items.map { it.item.id })
        assertEquals("a", shown.items[0].item.name)
    }

    @Test
    fun aTickHereGoesFirstAmongTheBoughtLastTickedFirst() {
        val shown =
            shownWaiting(
                details,
                listOf(
                    entry(OutboxKind.Tick, "a", at = "2026-12-16T10:00:00Z"),
                    entry(OutboxKind.Tick, "b", at = "2026-12-16T11:00:00Z"),
                ),
            )

        assertEquals(listOf("b", "a", "c", "d"), shown.items.map { it.item.id })
        assertEquals("m1", shown.items[0].item.boughtBy)
        assertEquals(0, shown.list.openItemCount)
        assertEquals(4, shown.list.boughtItemCount)
    }

    @Test
    fun aTickOnABoughtItemKeepsTheFirstBuyer() {
        val shown = shownWaiting(details, listOf(entry(OutboxKind.Tick, "c")))

        val c = shown.items.single { it.item.id == "c" }
        assertEquals("m2", c.item.boughtBy)
        assertEquals(false, c.waiting)
    }

    @Test
    fun anUntickHereComesAfterThoseToBuy() {
        val shown = shownWaiting(details, listOf(entry(OutboxKind.Untick, "d"), add("n1", NewItem("Bread"))))

        assertEquals(listOf("a", "b", "d", "n1", "c"), shown.items.map { it.item.id })
        assertEquals(null, shown.items[2].item.boughtBy)
        assertEquals(4, shown.list.openItemCount)
        assertEquals(1, shown.list.boughtItemCount)
    }

    @Test
    fun anEditChangesOnlyItsFieldsAndClearsWithNull() {
        val withNote = details.copy(items = listOf(item("a").copy(note = "Oat", unit = ItemUnit.Litres)))
        val changes = ItemChanges(name = FieldChange.Set(" Oat milk "), unit = FieldChange.Set(null))
        val edit = entry(OutboxKind.Edit, "a", payload = changes.toPayload().toString())

        val shown = shownWaiting(withNote, listOf(edit)).items.single()

        assertEquals("Oat milk", shown.item.name)
        assertEquals(null, shown.item.unit)
        assertEquals("Oat", shown.item.note)
        assertEquals(true, shown.waiting)
    }

    @Test
    fun aChangeHereClearsWhatTheItemWasChangedThroughButNotWhatItWasAddedThrough() {
        val claude = ThroughConnection("c1", "Claude", "m1")
        val made = MadeThrough(added = claude, changed = claude)
        val items = listOf(item("a"), item("b"), item("c", "2026-12-12T10:00:00Z"))
        val assisted = details.copy(items = items.map { it.copy(madeThrough = made) })
        val rename = ItemChanges(name = FieldChange.Set("Oat milk")).toPayload().toString()
        val changes =
            listOf(entry(OutboxKind.Tick, "a"), entry(OutboxKind.Edit, "b", payload = rename), entry(OutboxKind.Untick, "c"))

        val shown = shownWaiting(assisted, changes)

        assertEquals(List(3) { MadeThrough(added = claude) }, shown.items.map { it.item.madeThrough })
    }

    @Test
    fun anotherListsChangesAreLeftOut() {
        val shown = shownWaiting(details, listOf(entry(OutboxKind.Tick, "a", listId = "l2")))

        assertEquals(false, shown.items.any { it.waiting })
    }

    @Test
    fun aTickBeingSavedLeavesTheItemWhereItIsWithASpinner() {
        val shown = shownList(details, listOf(OverlayChange(entry(OutboxKind.Tick, "a"), OverlayState.Saving)))

        assertEquals(listOf("a", "b", "c", "d"), shown.items.map { it.item.id })
        val a = shown.items.first()
        assertEquals(true, a.saving)
        assertEquals(false, a.waiting)
        assertEquals(null, a.item.boughtBy)
        assertEquals(2, shown.list.openItemCount)
    }

    @Test
    fun aTickBeingSavedThatTheServerHasShowsNoSpinner() {
        val shown = shownList(details, listOf(OverlayChange(entry(OutboxKind.Tick, "c"), OverlayState.Saving)))

        assertEquals(false, shown.items.single { it.item.id == "c" }.saving)
    }

    @Test
    fun aSentTickShowsAsMadeWithoutWaitingUntilTheListLoadsAgain() {
        val shown = shownList(details, listOf(OverlayChange(entry(OutboxKind.Tick, "a"), OverlayState.Sent)))

        assertEquals(listOf("b", "a", "c", "d"), shown.items.map { it.item.id })
        val a = shown.items[1]
        assertEquals("m1", a.item.boughtBy)
        assertEquals(false, a.waiting)
        assertEquals(false, a.saving)
    }
}
