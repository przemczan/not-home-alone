package com.nothomealone.shoppinglist.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.shoppinglist.data.DroppedChange
import com.nothomealone.shoppinglist.data.ListsScreenData
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.data.ShoppingPermissions
import com.nothomealone.shoppinglist.data.ShoppingRepository
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * The family's lists (design 6.1) and the archived ones: making a list, which then opens, and each list's
 * actions from its long-press sheet. Every one needs a connection; a failure, offline one included, comes
 * back as a [ShoppingNotice.Failed]. The offline changes the server dropped are named until dismissed
 * (design 6.8).
 */
class ShoppingListsViewModel(
    private val repository: ShoppingRepository,
    offlineState: OfflineState,
) : ViewModel() {
    private val noticeChannel = Channel<ShoppingNotice>(Channel.BUFFERED)
    private val madeChannel = Channel<String>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ShoppingNotice> = noticeChannel.receiveAsFlow()

    /** The id of each list made here, which the screen opens at once. */
    val made: Flow<String> = madeChannel.receiveAsFlow()

    /** How many changes the outbox just sent: "Back online. {{count}} changes sent.". */
    val sent: Flow<Int> = repository.sent

    val uiState: StateFlow<ShoppingListsUiState> =
        combine(
            repository.lists,
            repository.permissions,
            offlineState.offline.map { it != null },
            repository.droppedChanges,
        ) { lists, permissions, offline, dropped ->
            ShoppingListsUiState(lists = lists, permissions = permissions, offline = offline, droppedChanges = dropped)
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ShoppingListsUiState())

    /** Pull to refresh and "Try again". */
    suspend fun refresh() = repository.refreshLists()

    /** "Make the list" in the New list sheet; the sheet checks there is a name. */
    fun onCreate(
        name: String,
        isPrivate: Boolean,
    ) = change {
        val list = repository.createList(name.trim(), isPrivate)
        madeChannel.send(list.id)
    }

    /** "Save the name"; the same name sends nothing. */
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

    /** The share dialog's "Share". */
    fun onShare(list: ShoppingList) = change { repository.shareList(list.id) }

    /** "Archive", at once, with Undo on the snackbar that follows. */
    fun onArchive(list: ShoppingList) =
        change {
            repository.setArchived(list.id, archived = true)
            noticeChannel.send(ShoppingNotice.Archived(list))
        }

    /** "Restore", and Undo after archiving. */
    fun onRestore(list: ShoppingList) = change { repository.setArchived(list.id, archived = false) }

    /** The delete dialog's "Delete". */
    fun onDelete(list: ShoppingList) = change { repository.deleteList(list.id) }

    /** Dismiss on the notice naming the dropped changes. */
    fun onDismissDropped() {
        viewModelScope.launch { repository.dismissDroppedChanges() }
    }

    private fun change(action: suspend () -> Unit) {
        viewModelScope.launch {
            try {
                action()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                noticeChannel.send(ShoppingNotice.Failed(exception))
            }
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class ShoppingListsUiState(
    val lists: LoadState<ListsScreenData> = LoadState.Loading,
    val permissions: ShoppingPermissions = ShoppingPermissions.None,
    /** The phone is offline. */
    val offline: Boolean = false,
    /** The offline changes the server didn't apply, named until dismissed. */
    val droppedChanges: List<DroppedChange> = emptyList(),
) {
    private val data: ListsScreenData? get() = (lists as? LoadState.Content)?.data

    /**
     * Changes to lists are off, saying "Needs a connection": offline, or while the lists come from the
     * phone's copy as the server can't be reached.
     */
    val needsConnection: Boolean get() = offline || data?.fromOfflineCopy == true

    /** How many lists are archived, for the Archived row. */
    val archivedCount: Int get() = data?.lists?.count { it.archived } ?: 0
}

/** The lists not archived, those the member pinned first, each group in the server's order (oldest first). */
fun currentLists(lists: List<ShoppingList>): List<ShoppingList> = lists.filterNot { it.archived }.sortedByDescending { it.pinned }

/** The archived lists, in the server's order. */
fun archivedLists(lists: List<ShoppingList>): List<ShoppingList> = lists.filter { it.archived }
