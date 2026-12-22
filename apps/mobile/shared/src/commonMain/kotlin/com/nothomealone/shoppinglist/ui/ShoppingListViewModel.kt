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
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * One list, and shopping mode's list as well: its items with the member's waiting changes, grouped by the family's
 * category order, the suggestions to add from, and every change to the items and the list. Adding, ticking and editing
 * go through the outbox and work offline; the rest needs a connection. Each change comes back as a [ShoppingNotice].
 *
 * An item ticked here keeps its place until the member leaves the list ([onLeave]), so no row moves under the thumb.
 * In shopping mode ([startShoppingMode]) the items there when it opened are seen; one another member adds
 * afterwards is new until the member opens or ticks it ([ShoppingListUiState.isNew]).
 *
 * Deleting an item and clearing the bought ones can be undone while their snackbar shows ([UndoableRemoval]).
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

    private val visit = MutableStateFlow(Visit())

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
            visit,
            repository.outboxStatus(),
        ) { state, boughtOpen, removed, visit, outbox ->
            state.copy(boughtOpen = boughtOpen, removedItemIds = removed, visit = visit, outbox = outbox)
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

    /** The circle: ticks [item] as bought, or unticks it; in shopping mode it is seen. */
    fun onSetBought(
        item: ShoppingItem,
        bought: Boolean,
    ) {
        onSeen(item.id)
        visit.update { it.copy(tickedItemIds = if (bought) it.tickedItemIds + item.id else it.tickedItemIds - item.id) }
        changes.change { repository.setBought(listId, item, bought) }
    }

    /**
     * Shopping mode opened: the items on the list once it loads are seen. Called again, as when the screen
     * comes back, it keeps what was seen.
     */
    suspend fun startShoppingMode() {
        if (visit.value.seenItemIds != null) return
        val data = uiState.first { it.data != null }.data ?: return
        val there =
            data.shown.items
                .map { it.item.id }
                .toSet()
        visit.update { it.copy(seenItemIds = it.seenItemIds ?: there) }
    }

    /** In shopping mode, the member opened or ticked the item [itemId]: it is no longer new. */
    fun onSeen(itemId: String) = visit.update { it.copy(seenItemIds = it.seenItemIds?.plus(itemId)) }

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

    /** Someone deleted the item the member had open. */
    fun onItemGone() = changes.say(NoticeText.Words(Res.string.shopping_list_item_panel_gone))

    /** Stars [name] as a family favourite, or unstars the favourite of that name. */
    fun onToggleFavourite(name: String) =
        changes.toggleFavourite(repository, name, favouriteNamed(uiState.value.suggestions, name)?.favouriteId)

    /** Opens or folds the Bought group, remembered on this phone. */
    fun onSetBoughtOpen(open: Boolean) {
        viewModelScope.launch { preferences.setShoppingBoughtOpen(open) }
    }

    /** "Clear": hides what shows under Bought at once and offers Undo. */
    fun onClearBought() {
        val data = uiState.value.data ?: return
        val ids =
            uiState.value
                .groups(data)
                .bought
                .map { it.item.id }
                .toSet()
        removal.remove(ids, NoticeText.Counted(Res.plurals.shopping_list_clear_bought_cleared, ids.size)) {
            // Only the items hidden at the tap: one ticked off during the Undo window stays.
            repository.clearBought(listId, ids)
        }
    }

    /** The member left the list: a removal still waiting for its snackbar goes now, and what was ticked goes under Bought. */
    fun onLeave() {
        removal.sendWaiting()
        visit.update { it.copy(tickedItemIds = emptySet()) }
    }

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

/** What the member did since they opened the list. */
data class Visit(
    /** Ticked as bought, so they keep their place. */
    val tickedItemIds: Set<String> = emptySet(),
    /** Shopping mode's seen items: those there when it opened, and those opened or ticked since; null outside it. */
    val seenItemIds: Set<String>? = null,
)

data class ShoppingListUiState(
    val list: LoadState<ListScreenData> = LoadState.Loading,
    /** The family's category order, or every category in its fixed order until it loads. */
    val categoryOrder: List<Category> = Category.entries,
    /** The family's favourites and history, for quick add; none until they load. */
    val suggestions: List<Suggestion> = emptyList(),
    val permissions: ShoppingPermissions = ShoppingPermissions.None,
    /** The phone is offline. */
    val offline: Boolean = false,
    /** Whether the Bought group is open, as this phone remembers it: open by default. */
    val boughtOpen: Boolean = true,
    /** The items deleted or cleared here, hidden while the server may not know yet. */
    val removedItemIds: Set<String> = emptySet(),
    val visit: Visit = Visit(),
    /** The family, to name who added an item; none until they load. */
    val members: List<Member> = emptyList(),
    val outbox: OutboxStatus = OutboxStatus(),
) {
    val data: ListScreenData? get() = (list as? LoadState.Content)?.data

    /**
     * Deleting an item, clearing and every change to the list itself are off, saying "Needs a connection":
     * offline, or while the list comes from the phone's copy as the server can't be reached.
     */
    val needsConnection: Boolean get() = offline || data?.fromOfflineCopy == true

    /** Whether the member may add, tick and edit the items: off for view only and an archived list. */
    val mayChangeItems: Boolean get() = data?.let { permissions.mayChangeItems(it.shown.list) } == true

    /**
     * In shopping mode, whether [item] stands out as "New", as on the web: not seen, still to
     * buy, and added by another member.
     */
    fun isNew(item: ShoppingItem): Boolean {
        val seen = visit.seenItemIds ?: return false
        val memberId = permissions.memberId ?: return false
        return item.id !in seen && !item.bought && item.addedBy != memberId
    }

    /** Whether the member may delete [item], given a connection. */
    fun mayDelete(item: ShoppingItem): Boolean = data?.let { permissions.mayDeleteItem(it.shown.list, item) } == true

    /** [data]'s items grouped by the family's order, the removed ones left out and those ticked in this visit in their place. */
    fun groups(data: ListScreenData): ListGroups = groupItems(data.shown.items, categoryOrder, removedItemIds, visit.tickedItemIds)
}
