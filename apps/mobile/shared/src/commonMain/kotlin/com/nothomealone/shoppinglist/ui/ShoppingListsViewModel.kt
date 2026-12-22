package com.nothomealone.shoppinglist.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.shoppinglist.data.ListsScreenData
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.data.ShoppingPermissions
import com.nothomealone.shoppinglist.data.ShoppingRepository
import com.nothomealone.states.OfflineState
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
 * The family's lists, current and archived: making a list, which then opens, and each list's own changes
 * ([list]). Every one needs a connection; a failure, offline one included, comes back as a
 * [ShoppingNotice.Failed]. The offline changes the server dropped are named until dismissed.
 */
class ShoppingListsViewModel(
    private val repository: ShoppingRepository,
    offlineState: OfflineState,
) : ViewModel() {
    private val changes = ShoppingChanges(viewModelScope)
    private val madeChannel = Channel<String>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ShoppingNotice> = changes.notices

    /** The id of each list made here, which the screen opens at once. */
    val made: Flow<String> = madeChannel.receiveAsFlow()

    /** How many changes the outbox just sent: "Back online. {{count}} changes sent.". */
    val sent: Flow<Int> = repository.sent

    val uiState: StateFlow<ShoppingListsUiState> =
        combine(
            repository.lists,
            repository.permissions,
            offlineState.offline.map { it != null },
            repository.outboxStatus(),
        ) { lists, permissions, offline, outbox ->
            ShoppingListsUiState(lists = lists, permissions = permissions, offline = offline, outbox = outbox)
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ShoppingListsUiState())

    /** Pull to refresh and "Try again". */
    suspend fun refresh() = repository.refreshLists()

    /** The changes to a list itself, from its options. */
    val list: ListActions = changes.listActions(repository)

    /** "Make the list": the form checks there is a name. */
    fun onCreate(
        name: String,
        isPrivate: Boolean,
    ) = changes.change {
        val made = repository.createList(name.trim(), isPrivate)
        madeChannel.send(made.id)
    }

    /** Dismiss on the notice naming the dropped changes. */
    fun onDismissDropped() {
        viewModelScope.launch { repository.dismissDroppedChanges() }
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
    val outbox: OutboxStatus = OutboxStatus(),
) {
    val data: ListsScreenData? get() = (lists as? LoadState.Content)?.data

    val fromOfflineCopy: Boolean get() = data?.fromOfflineCopy == true

    val current: List<ShoppingList> get() = currentLists(data?.lists.orEmpty())

    val archived: List<ShoppingList> get() = archivedLists(data?.lists.orEmpty())

    /**
     * Changes to lists are away: offline, or while the lists come from the
     * phone's copy as the server can't be reached.
     */
    val needsConnection: Boolean get() = offline || fromOfflineCopy

    val archivedCount: Int get() = archived.size
}

/** The lists not archived, those the member pinned first, each group in the server's order (oldest first). */
fun currentLists(lists: List<ShoppingList>): List<ShoppingList> = lists.filterNot { it.archived }.sortedByDescending { it.pinned }

/** The archived lists, the last put away first. */
fun archivedLists(lists: List<ShoppingList>): List<ShoppingList> = lists.filter { it.archived }.sortedByDescending { it.archivedAt }
