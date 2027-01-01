package com.nothomealone.shoppinglist

import com.nothomealone.calendar.CalendarFixture
import com.nothomealone.data.cache.LoadState
import com.nothomealone.madethrough.MadeThrough
import com.nothomealone.madethrough.ThroughConnection
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.ItemUnit
import com.nothomealone.shoppinglist.data.ListScreenData
import com.nothomealone.shoppinglist.data.ListsScreenData
import com.nothomealone.shoppinglist.data.ShoppingItem
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.data.ShoppingPermissions
import com.nothomealone.shoppinglist.data.ShownItem
import com.nothomealone.shoppinglist.data.ShownList
import com.nothomealone.shoppinglist.data.Suggestion
import com.nothomealone.shoppinglist.ui.CategoryOrderUiState
import com.nothomealone.shoppinglist.ui.OutboxStatus
import com.nothomealone.shoppinglist.ui.ShoppingHistoryUiState
import com.nothomealone.shoppinglist.ui.ShoppingListUiState
import com.nothomealone.shoppinglist.ui.ShoppingListsUiState
import kotlin.time.Instant

/** The shopping lists the screens' tests show, seen by Anna (`m1`). */
object ShoppingStates {
    /** Anna with edit, a Parent. */
    val editor = ShoppingPermissions(memberId = "m1", canEdit = true, isParentOrAdmin = true)

    /** Ola with view only. */
    val viewer = ShoppingPermissions(memberId = "m3", canEdit = false, isParentOrAdmin = false)

    /** Tomek with edit, a Child: he deletes only what he made. */
    val child = ShoppingPermissions(memberId = "m2", canEdit = true, isParentOrAdmin = false)

    fun list(
        id: String,
        name: String,
        open: Int = 0,
        bought: Int = 0,
        pinned: Boolean = false,
        isPrivate: Boolean = false,
        archived: Boolean = false,
        ownerId: String = "m1",
    ) = ShoppingList(
        id = id,
        name = name,
        ownerId = ownerId,
        createdAt = Instant.parse("2025-03-01T10:00:00Z"),
        openItemCount = open,
        boughtItemCount = bought,
        isPrivate = isPrivate,
        // In a year gone by, so its day reads the same whenever the tests run.
        archivedAt = if (archived) Instant.parse("2025-08-30T10:00:00Z") else null,
        pinned = pinned,
    )

    // In the server's order, oldest first: the pinned ones come first on screen.
    val lists =
        listOf(
            list("l1", "Pharmacy", open = 3),
            list("l2", "Weekly shop", open = 7, bought = 5, pinned = true),
            list("l3", "Christmas presents", open = 4, bought = 2, isPrivate = true),
            list("l4", "Jan's birthday party", open = 9, bought = 3, pinned = true, ownerId = "m2"),
            list("l5", "Summer barbecue", archived = true),
            list("l6", "Easter", open = 1, archived = true),
        )

    val suggestions =
        listOf(
            Suggestion("Milk", "h1", "f1", Category.Dairy, ItemUnit.Litres, 2.0, 12, Instant.parse("2026-12-14T10:00:00Z")),
            Suggestion("Coffee", null, "f2", Category.Pantry, ItemUnit.Pack, 1.0, 0, null),
            Suggestion("Bread", "h2", null, Category.Bakery, ItemUnit.Pieces, 1.0, 1, Instant.parse("2026-12-15T10:00:00Z")),
        )

    fun item(
        id: String,
        name: String,
        category: Category,
        quantity: Double = 1.0,
        unit: ItemUnit? = null,
        note: String? = null,
        addedBy: String = "m1",
        bought: Boolean = false,
        waiting: Boolean = false,
        saving: Boolean = false,
        madeThrough: MadeThrough = MadeThrough.Directly,
    ) = ShownItem(
        item =
            ShoppingItem(
                id = id,
                name = name,
                quantity = quantity,
                unit = unit,
                category = category,
                note = note,
                addedBy = addedBy,
                // A past year, as the panel leaves out the real clock's own year.
                addedAt = Instant.parse("2025-12-15T18:00:00Z"),
                boughtBy = if (bought) "m2" else null,
                boughtAt = if (bought) Instant.parse("2026-12-16T08:14:00Z") else null,
                madeThrough = madeThrough,
            ),
        waiting = waiting,
        saving = saving,
    )

    /** Weekly shop: Butter was changed offline and waits to be sent; three items are bought. */
    val items =
        listOf(
            item("i1", "Tomatoes", Category.Produce, unit = ItemUnit.Kilograms),
            item("i2", "Bananas", Category.Produce, quantity = 6.0, unit = ItemUnit.Pieces, addedBy = "m2"),
            item("i3", "Milk", Category.Dairy, quantity = 2.0, unit = ItemUnit.Litres, note = "the 3.2% one"),
            item("i4", "Eggs", Category.Dairy, quantity = 10.0, unit = ItemUnit.Pieces, note = "free range", addedBy = "m2"),
            item("i5", "Butter", Category.Dairy, quantity = 2.0, unit = ItemUnit.Pack, waiting = true),
            item("i6", "Bread", Category.Bakery, unit = ItemUnit.Pieces, note = "sourdough"),
            item("i7", "Coffee", Category.Pantry, unit = ItemUnit.Pack, note = "beans"),
            item("i8", "Rice", Category.Pantry, unit = ItemUnit.Kilograms, bought = true),
            item("i9", "Yoghurt", Category.Dairy, quantity = 4.0, bought = true),
            item("i10", "Apples", Category.Produce, quantity = 1.5, unit = ItemUnit.Kilograms, bought = true),
        )

    /** What Anna had Claude add, and Home Assistant change: a long name beside its amount. */
    val assistedItems =
        listOf(
            item(
                "i3",
                "Milk",
                Category.Dairy,
                quantity = 2.0,
                unit = ItemUnit.Litres,
                madeThrough = MadeThrough(added = ThroughConnection("c1", "Claude", "m1")),
            ),
            item("i6", "Bread", Category.Bakery, unit = ItemUnit.Pieces),
            item(
                "i12",
                "Dishwasher tablets without phosphates",
                Category.Household,
                unit = ItemUnit.Pack,
                madeThrough = MadeThrough(changed = ThroughConnection("c2", "Home Assistant", null)),
            ),
        )

    fun listScreen(
        items: List<ShownItem> = this.items,
        fromOfflineCopy: Boolean = false,
        archived: Boolean = false,
        isPrivate: Boolean = false,
    ) = ListScreenData(
        shown =
            ShownList(
                list("l2", "Weekly shop", open = 7, bought = 3, pinned = !archived, isPrivate = isPrivate, archived = archived),
                items,
            ),
        fromOfflineCopy = fromOfflineCopy,
    )

    fun listState(
        items: List<ShownItem> = this.items,
        permissions: ShoppingPermissions = editor,
        offline: Boolean = false,
        fromOfflineCopy: Boolean = false,
        boughtOpen: Boolean = true,
        removedItemIds: Set<String> = emptySet(),
        outbox: OutboxStatus = OutboxStatus(),
        archived: Boolean = false,
        isPrivate: Boolean = false,
    ) = ShoppingListUiState(
        list = LoadState.Content(listScreen(items, fromOfflineCopy, archived, isPrivate), LOADED_AT),
        categoryOrder = Category.entries,
        suggestions = suggestions,
        permissions = permissions,
        offline = offline,
        boughtOpen = boughtOpen,
        removedItemIds = removedItemIds,
        members = CalendarFixture.members,
        outbox = outbox,
    )

    fun listsState(
        lists: List<ShoppingList> = this.lists,
        permissions: ShoppingPermissions = editor,
        offline: Boolean = false,
        fromOfflineCopy: Boolean = false,
    ) = ShoppingListsUiState(
        lists = LoadState.Content(ListsScreenData(lists, fromOfflineCopy), LOADED_AT),
        permissions = permissions,
        offline = offline,
    )

    fun historyState(
        suggestions: List<Suggestion> = this.suggestions,
        lists: List<ShoppingList> = this.lists,
        permissions: ShoppingPermissions = editor,
        offline: Boolean = false,
    ) = ShoppingHistoryUiState(
        suggestions = LoadState.Content(suggestions, LOADED_AT),
        lists = LoadState.Content(ListsScreenData(lists, fromOfflineCopy = offline), LOADED_AT),
        permissions = permissions,
        offline = offline,
    )

    fun orderState(
        permissions: ShoppingPermissions = editor,
        offline: Boolean = false,
    ) = CategoryOrderUiState(
        order = LoadState.Content(Category.entries, LOADED_AT),
        permissions = permissions,
        offline = offline,
    )
}
