package com.nothomealone.shoppinglist

import com.nothomealone.data.cache.LoadState
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.DroppedChange
import com.nothomealone.shoppinglist.data.ItemChanges
import com.nothomealone.shoppinglist.data.ListScreenData
import com.nothomealone.shoppinglist.data.ListsScreenData
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.data.OutboxSending
import com.nothomealone.shoppinglist.data.ShoppingItem
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.data.ShoppingPermissions
import com.nothomealone.shoppinglist.data.ShoppingRepository
import com.nothomealone.shoppinglist.data.Suggestion
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.time.Instant

/** When the fakes' content was loaded. */
val LOADED_AT: Instant = Instant.parse("2026-12-16T08:00:00Z")

/**
 * A [ShoppingRepository] the screens' tests drive: its lists, one list, suggestions, order and permissions
 * are set directly, as is the outbox's state, each change is recorded as a line in [calls], and [failure]
 * makes the next online-only ones throw instead; the changes through the outbox never fail, as offline.
 */
class FakeShoppingRepository(
    lists: List<ShoppingList> = ShoppingStates.lists,
    permissions: ShoppingPermissions = ShoppingStates.editor,
) : ShoppingRepository {
    val listState = MutableStateFlow<LoadState<ListScreenData>>(LoadState.Content(ShoppingStates.listScreen(), LOADED_AT))
    val listsState =
        MutableStateFlow<LoadState<ListsScreenData>>(LoadState.Content(ListsScreenData(lists, fromOfflineCopy = false), LOADED_AT))
    val suggestionsState = MutableStateFlow<LoadState<List<Suggestion>>>(LoadState.Content(ShoppingStates.suggestions, LOADED_AT))
    val categoryOrderState = MutableStateFlow<LoadState<List<Category>>>(LoadState.Content(Category.entries.toList(), LOADED_AT))
    val permissionsState = MutableStateFlow(permissions)
    val calls = mutableListOf<String>()
    var failure: Exception? = null

    override val lists: Flow<LoadState<ListsScreenData>> = listsState
    override val suggestions: Flow<LoadState<List<Suggestion>>> = suggestionsState
    override val categoryOrder: Flow<LoadState<List<Category>>> = categoryOrderState
    override val permissions: Flow<ShoppingPermissions> = permissionsState
    override val waitingChangeCount = MutableStateFlow(0)
    override val sending = MutableStateFlow<OutboxSending>(OutboxSending.Idle)
    override val sent = MutableSharedFlow<Int>()
    override val droppedChanges = MutableStateFlow<List<DroppedChange>>(emptyList())

    override fun list(listId: String): Flow<LoadState<ListScreenData>> = listState

    override suspend fun dismissDroppedChanges() {
        calls += "dismissDroppedChanges"
        droppedChanges.value = emptyList()
    }

    override suspend fun refreshLists() {
        calls += "refreshLists"
    }

    override suspend fun refreshList(listId: String) = Unit

    override suspend fun refreshSuggestions() {
        calls += "refreshSuggestions"
    }

    override suspend fun refreshCategoryOrder() {
        calls += "refreshCategoryOrder"
    }

    override suspend fun addItem(
        listId: String,
        item: NewItem,
    ): String {
        calls += "addItem $listId $item"
        return "new-item"
    }

    override suspend fun setBought(
        listId: String,
        item: ShoppingItem,
        bought: Boolean,
    ) {
        calls += "setBought $listId ${item.id} $bought"
    }

    override suspend fun editItem(
        listId: String,
        item: ShoppingItem,
        changes: ItemChanges,
    ) {
        calls += "editItem $listId ${item.id} $changes"
    }

    override suspend fun addItemNow(
        listId: String,
        itemId: String,
        item: NewItem,
    ) = record("addItemNow $listId $item")

    override suspend fun createList(
        name: String,
        isPrivate: Boolean,
    ): ShoppingList {
        record("createList $name private=$isPrivate")
        return ShoppingStates.list(id = "new", name = name, isPrivate = isPrivate)
    }

    override suspend fun renameList(
        listId: String,
        name: String,
    ) = record("renameList $listId $name")

    override suspend fun setPinned(
        listId: String,
        pinned: Boolean,
    ) = record("setPinned $listId $pinned")

    override suspend fun shareList(listId: String) = record("shareList $listId")

    override suspend fun setArchived(
        listId: String,
        archived: Boolean,
    ) = record("setArchived $listId $archived")

    override suspend fun deleteList(listId: String) = record("deleteList $listId")

    override suspend fun deleteItem(
        listId: String,
        itemId: String,
    ) = record("deleteItem $listId $itemId")

    override suspend fun deleteItems(
        listId: String,
        itemIds: Set<String>,
    ) = record("deleteItems $listId ${itemIds.joinToString(",")}")

    override suspend fun clearBought(
        listId: String,
        itemIds: Set<String>,
    ): Int {
        record("clearBought $listId ${itemIds.sorted().joinToString(",")}")
        return itemIds.size
    }

    override suspend fun starFavourite(name: String): String {
        record("starFavourite $name")
        return "new-favourite"
    }

    override suspend fun unstarFavourite(favouriteId: String) = record("unstarFavourite $favouriteId")

    override suspend fun removeHistoryEntry(historyId: String) = record("removeHistoryEntry $historyId")

    override suspend fun setCategoryOrder(categories: List<Category>) {
        record("setCategoryOrder ${categories.joinToString(",") { it.key }}")
        categoryOrderState.value = LoadState.Content(categories, LOADED_AT)
    }

    private fun record(call: String) {
        failure?.let { throw it }
        calls += call
    }
}
