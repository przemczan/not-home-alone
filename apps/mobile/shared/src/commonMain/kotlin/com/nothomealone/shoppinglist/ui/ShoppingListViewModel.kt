package com.nothomealone.shoppinglist.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.shoppinglist.data.Category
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
import kotlinx.coroutines.CancellationException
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
 * One list (design 6.2–6.5), and shopping mode's list (6.6) as well: its items with the member's waiting
 * changes, grouped by the family's category order, the suggestions for quick add, and every change to
 * the items and the list. Adding, ticking and editing go through the outbox and work offline; the rest
 * needs a connection, and a failure comes back as a [ShoppingNotice.Failed]. The outbox's state shows
 * too: what waits, what is being sent, and the changes the server dropped (6.7, 6.8).
 *
 * In shopping mode ([startShoppingMode]) the items there when it opened are seen; one another member adds
 * afterwards is new until the member opens or ticks it ([ShoppingListUiState.isNew]).
 *
 * Clearing the bought items hides them at once and offers Undo ([ShoppingNotice.BoughtCleared]); the
 * clear is sent only once that snackbar goes without Undo, or the member leaves the list, on the
 * [appScope] so leaving doesn't cancel it.
 */
class ShoppingListViewModel(
    private val listId: String,
    private val repository: ShoppingRepository,
    offlineState: OfflineState,
    private val preferences: DevicePreferences,
    private val appScope: AppScope,
) : ViewModel() {
    private val noticeChannel = Channel<ShoppingNotice>(Channel.BUFFERED)
    private val deletedChannel = Channel<Unit>(Channel.BUFFERED)

    /** The bought items hidden as cleared: those waiting for their snackbar to go, and those sent. */
    private val clearedItemIds = MutableStateFlow<Set<String>>(emptySet())

    /** Shopping mode's seen items: those there when it opened, and those opened or ticked since; null outside it. */
    private val seenItemIds = MutableStateFlow<Set<String>?>(null)

    /** The bought items whose clear waits for its snackbar to go, or null. */
    private var pendingClear: Set<String>? = null

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ShoppingNotice> = noticeChannel.receiveAsFlow()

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
            clearedItemIds,
            seenItemIds,
            repository.outboxStatus(),
        ) { state, boughtOpen, cleared, seen, outbox ->
            state.copy(boughtOpen = boughtOpen, clearedItemIds = cleared, seenItemIds = seen, outbox = outbox)
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ShoppingListUiState())

    /** Pull to refresh and "Try again". */
    suspend fun refresh() = repository.refreshList(listId)

    /** Quick add, a suggestion tapped, or the item sheet's new item. */
    fun onAdd(item: NewItem) = change { repository.addItem(listId, item) }

    /** The checkbox: ticks [item] as bought, or unticks it; in shopping mode it is seen. */
    fun onSetBought(
        item: ShoppingItem,
        bought: Boolean,
    ) {
        onSeen(item.id)
        change { repository.setBought(listId, item, bought) }
    }

    /**
     * Shopping mode opened: the items on the list once it loads are seen. Called again, as when the screen
     * comes back, it keeps what was seen.
     */
    suspend fun startShoppingMode() {
        if (seenItemIds.value != null) return
        val data = uiState.first { it.data != null }.data ?: return
        seenItemIds.compareAndSet(
            null,
            data.shown.items
                .map { it.item.id }
                .toSet(),
        )
    }

    /** In shopping mode, the member opened or ticked the item [itemId]: it is no longer new. */
    fun onSeen(itemId: String) = seenItemIds.update { it?.plus(itemId) }

    /** Dismiss on the notice naming the dropped changes. */
    fun onDismissDropped() {
        viewModelScope.launch { repository.dismissDroppedChanges() }
    }

    /** The item sheet's Save; changes that change nothing send nothing. */
    fun onEdit(
        item: ShoppingItem,
        changes: ItemChanges,
    ) {
        if (changes.isEmpty) return
        change { repository.editItem(listId, item, changes) }
    }

    /** The delete dialog's "Delete". */
    fun onDeleteItem(item: ShoppingItem) = change { repository.deleteItem(listId, item.id) }

    /** The item sheet's star: stars [name] as a family favourite, or unstars the favourite of that name. */
    fun onSetFavourite(
        name: String,
        favourite: Boolean,
    ) = change {
        if (favourite) {
            repository.starFavourite(name)
        } else {
            favouriteNamed(uiState.value.suggestions, name)?.favouriteId?.let { repository.unstarFavourite(it) }
        }
    }

    /** Opens or folds the Bought group, remembered on this phone. */
    fun onSetBoughtOpen(open: Boolean) {
        viewModelScope.launch { preferences.setShoppingBoughtOpen(open) }
    }

    /** "Clear bought items": hides them at once and offers Undo; a clear still waiting is sent first. */
    fun onClearBought() {
        val data = uiState.value.data ?: return
        val ids =
            uiState.value
                .groups(data)
                .bought
                .map { it.item.id }
                .toSet()
        if (ids.isEmpty()) return
        sendClear()
        pendingClear = ids
        clearedItemIds.update { it + ids }
        noticeChannel.trySend(ShoppingNotice.BoughtCleared(ids))
    }

    /** Undo on the cleared snackbar: the items show again, and nothing is sent. */
    fun onUndoClear(itemIds: Set<String>) {
        if (pendingClear != itemIds) return
        pendingClear = null
        clearedItemIds.update { it - itemIds }
    }

    /** The cleared snackbar went without Undo: the clear goes to the server. */
    fun onClearKept(itemIds: Set<String>) {
        if (pendingClear == itemIds) sendClear()
    }

    /** The member left the list: a clear still waiting for its snackbar goes now. */
    fun onLeave() = sendClear()

    override fun onCleared() = sendClear()

    private fun sendClear() {
        val ids = pendingClear ?: return
        pendingClear = null
        appScope.launch {
            // Only the items hidden at the tap: one ticked off during the Undo window stays.
            attempt(onFailure = { clearedItemIds.update { it - ids } }) { repository.clearBought(listId, ids) }
        }
    }

    fun onRename(
        list: ShoppingList,
        name: String,
    ) {
        val trimmed = name.trim()
        if (trimmed.isEmpty() || trimmed == list.name) return
        change { repository.renameList(list.id, trimmed) }
    }

    fun onSetPinned(
        list: ShoppingList,
        pinned: Boolean,
    ) = change { repository.setPinned(list.id, pinned) }

    fun onShare(list: ShoppingList) = change { repository.shareList(list.id) }

    /** "Archive", at once, with Undo on the snackbar that follows. */
    fun onArchive(list: ShoppingList) =
        change {
            repository.setArchived(list.id, archived = true)
            noticeChannel.send(ShoppingNotice.Archived(list))
        }

    fun onRestore(list: ShoppingList) = change { repository.setArchived(list.id, archived = false) }

    /** The delete dialog's "Delete": the list goes, and the screen with it. */
    fun onDelete(list: ShoppingList) =
        change {
            repository.deleteList(list.id)
            deletedChannel.send(Unit)
        }

    private fun change(action: suspend () -> Unit) {
        viewModelScope.launch { attempt(action = action) }
    }

    private suspend fun attempt(
        onFailure: () -> Unit = {},
        action: suspend () -> Unit,
    ) {
        try {
            action()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (exception: Exception) {
            onFailure()
            noticeChannel.send(ShoppingNotice.Failed(exception))
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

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
    /** The bought items hidden as cleared. */
    val clearedItemIds: Set<String> = emptySet(),
    /** Shopping mode's seen items; null outside shopping mode. */
    val seenItemIds: Set<String>? = null,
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
     * In shopping mode, whether [item] stands out as "New" (design 6.6), as on the web: not seen, still to
     * buy, and added by another member.
     */
    fun isNew(item: ShoppingItem): Boolean {
        val seen = seenItemIds ?: return false
        val memberId = permissions.memberId ?: return false
        return item.id !in seen && !item.bought && item.addedBy != memberId
    }

    /** [data]'s items grouped by the family's order, the cleared ones left out. */
    fun groups(data: ListScreenData): ListGroups = groupItems(data.shown.items, categoryOrder, clearedItemIds)
}
