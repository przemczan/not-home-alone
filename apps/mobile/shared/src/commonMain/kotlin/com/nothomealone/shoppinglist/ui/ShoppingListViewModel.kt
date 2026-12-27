package com.nothomealone.shoppinglist.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.resources.Res
import com.nothomealone.resources.shopping_list_clear_bought_cleared
import com.nothomealone.resources.shopping_list_item_panel_gone
import com.nothomealone.resources.shopping_list_list_screen_deleted
import com.nothomealone.resources.shopping_list_list_screen_saved
import com.nothomealone.resources.shopping_list_select_items_deleted
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.FieldChange
import com.nothomealone.shoppinglist.data.ItemChanges
import com.nothomealone.shoppinglist.data.ListScreenData
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.data.ShoppingItem
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.data.ShoppingPermissions
import com.nothomealone.shoppinglist.data.ShoppingRepository
import com.nothomealone.shoppinglist.data.Suggestion
import com.nothomealone.shoppinglist.data.favouriteNamed
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * One list: its items with the member's waiting changes, grouped by the family's
 * category order, the suggestions to add from, and every change to the items and the list. Adding, ticking and editing
 * go through the outbox and work offline; the rest needs a connection. Each change comes back as a [ShoppingNotice].
 *
 * Deleting an item can be undone while its snackbar shows ([UndoableRemoval]).
 */
class ShoppingListViewModel(
    private val listId: String,
    private val repository: ShoppingRepository,
    membersRepository: MembersRepository,
    offlineState: OfflineState,
    private val preferences: DevicePreferences,
    appScope: AppScope,
) : ViewModel() {
    private val changes = ShoppingChanges(viewModelScope)
    private val removal = UndoableRemoval(changes, appScope)
    private val deletedChannel = Channel<Unit>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ShoppingNotice> = changes.notices

    /** Once the list is deleted here: the screen goes back. */
    val deleted: Flow<Unit> = deletedChannel.receiveAsFlow()

    /** How many changes the outbox just sent: "Back online. {{count}} changes sent.". */
    val sent: Flow<Int> = repository.sent

    private val loaded: Flow<ShoppingListUiState> =
        combine(
            repository.list(listId),
            repository.categoryOrder,
            repository.suggestions,
            repository.permissions,
            offlineState.offline.map { it != null },
        ) { list, order, suggestions, permissions, offline ->
            ShoppingListUiState(
                list = list,
                categoryOrder = (order as? LoadState.Content)?.data ?: Category.entries,
                suggestions = (suggestions as? LoadState.Content)?.data.orEmpty(),
                permissions = permissions,
                offline = offline,
            )
        }

    val uiState: StateFlow<ShoppingListUiState> =
        combine(
            loaded,
            preferences.shoppingBoughtOpen,
            removal.hidden,
            repository.outboxStatus(),
        ) { state, boughtOpen, removed, outbox ->
            state.copy(boughtOpen = boughtOpen, removedItemIds = removed, outbox = outbox)
        }.combine(membersRepository.members) { state, members ->
            state.copy(members = (members as? LoadState.Content)?.data.orEmpty())
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ShoppingListUiState())

    /** Pull to refresh and "Try again". */
    suspend fun refresh() = repository.refreshList(listId)

    /** What was typed, a name bought before, or the new item's form. */
    fun onAdd(item: NewItem) {
        val list = shownList ?: return
        changes.addItem(repository, list, item, mayUndo = !uiState.value.needsConnection)
    }

    /** The circle: ticks [item] as bought, or unticks it. */
    fun onSetBought(
        item: ShoppingItem,
        bought: Boolean,
    ) = changes.change { repository.setBought(listId, item, bought) }

    /** Dismiss on the notice naming the dropped changes. */
    fun onDismissDropped() {
        viewModelScope.launch { repository.dismissDroppedChanges() }
    }

    /** The item's Save; changes that change nothing send nothing. */
    fun onEdit(
        item: ShoppingItem,
        edits: ItemChanges,
    ) {
        if (edits.isEmpty) return
        changes.change {
            repository.editItem(listId, item, edits)
            val name = (edits.name as? FieldChange.Set)?.value ?: item.name
            changes.say(NoticeText.Words(Res.string.shopping_list_list_screen_saved, name))
        }
    }

    /** Hides the item at once and offers Undo. */
    fun onDeleteItem(item: ShoppingItem) {
        val list = shownList ?: return
        removal.remove(setOf(item.id), NoticeText.Words(Res.string.shopping_list_list_screen_deleted, item.name, list.name)) {
            repository.deleteItem(listId, item.id)
        }
    }

    /** Hides the picked items at once and offers Undo. */
    fun onDeleteItems(itemIds: Set<String>) =
        removal.remove(itemIds, NoticeText.Counted(Res.plurals.shopping_list_select_items_deleted, itemIds.size)) {
            repository.deleteItems(listId, itemIds)
        }

    /** Someone deleted the item the member had open. */
    fun onItemGone() = changes.say(NoticeText.Words(Res.string.shopping_list_item_panel_gone))

    /** Stars [name] as a family favourite, or unstars the favourite of that name. */
    fun onToggleFavourite(name: String) =
        changes.toggleFavourite(repository, name, favouriteNamed(uiState.value.suggestions, name)?.favouriteId)

    /** Opens or folds the Bought group, remembered on this phone. */
    fun onSetBoughtOpen(open: Boolean) {
        viewModelScope.launch { preferences.setShoppingBoughtOpen(open) }
    }

    /** Clears the bought items [itemIds], those the member was asked about: one ticked off since stays. */
    fun onClearBought(itemIds: Set<String>) =
        changes.change {
            val cleared = repository.clearBought(listId, itemIds)
            // None when another member cleared them first.
            if (cleared > 0) changes.say(NoticeText.Counted(Res.plurals.shopping_list_clear_bought_cleared, cleared))
        }

    /** The member left the list: a removal still waiting for its snackbar goes now. */
    fun onLeave() = removal.sendWaiting()

    override fun onCleared() = removal.sendWaiting()

    /** The changes to the list itself, from its options; once it is deleted the screen goes with it. */
    val listActions: ListActions = changes.listActions(repository, onDeleted = { deletedChannel.trySend(Unit) })

    private val shownList: ShoppingList?
        get() =
            uiState.value.data
                ?.shown
                ?.list

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class ShoppingListUiState(
    val list: LoadState<ListScreenData> = LoadState.Loading,
    /** The family's category order, or every category in its fixed order until it loads. */
    val categoryOrder: List<Category> = Category.entries,
    /** The family's favourites and history, to add from; none until they load. */
    val suggestions: List<Suggestion> = emptyList(),
    val permissions: ShoppingPermissions = ShoppingPermissions.None,
    /** The phone is offline. */
    val offline: Boolean = false,
    /** Whether the Bought group is open, as this phone remembers it: folded by default. */
    val boughtOpen: Boolean = false,
    /** The items deleted here, hidden while the server may not know yet. */
    val removedItemIds: Set<String> = emptySet(),
    /** The family, to name who added an item; none until they load. */
    val members: List<Member> = emptyList(),
    val outbox: OutboxStatus = OutboxStatus(),
) {
    val data: ListScreenData? get() = (list as? LoadState.Content)?.data

    /**
     * Deleting an item, clearing the bought ones and every change to the list itself are off, saying "Needs a connection":
     * offline, or while the list comes from the phone's copy as the server can't be reached.
     */
    val needsConnection: Boolean get() = offline || data?.fromOfflineCopy == true

    /** Whether the member may add, tick and edit the items: off for view only and an archived list. */
    val mayChangeItems: Boolean get() = data?.let { permissions.mayChangeItems(it.shown.list) } == true

    /** Whether the member may delete [item], given a connection. */
    fun mayDelete(item: ShoppingItem): Boolean = data?.let { permissions.mayDeleteItem(it.shown.list, item) } == true

    /** [data]'s items grouped by the family's order, the removed ones left out. */
    fun groups(data: ListScreenData): ListGroups = groupItems(data.shown.items, categoryOrder, removedItemIds)
}
