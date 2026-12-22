package com.nothomealone.shoppinglist.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.di.AppScope
import com.nothomealone.resources.Res
import com.nothomealone.resources.shopping_list_history_screen_removed
import com.nothomealone.shoppinglist.data.ListsScreenData
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.data.ShoppingPermissions
import com.nothomealone.shoppinglist.data.ShoppingRepository
import com.nothomealone.shoppinglist.data.Suggestion
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn

/**
 * The family's favourites and history. A member who may edit adds a name to one of the lists again, which goes
 * through the outbox and works offline, and while online stars and unstars names and removes history entries.
 * Each says what it did, with Undo; a removal is sent only once that can't be undone any more.
 */
class ShoppingHistoryViewModel(
    private val repository: ShoppingRepository,
    offlineState: OfflineState,
    appScope: AppScope,
) : ViewModel() {
    private val changes = ShoppingChanges(viewModelScope)
    private val removal = UndoableRemoval(changes, appScope)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ShoppingNotice> = changes.notices

    private val loaded: Flow<ShoppingHistoryUiState> =
        combine(
            repository.suggestions,
            repository.lists,
            repository.permissions,
            offlineState.offline.map { it != null },
            repository.outboxStatus(),
        ) { suggestions, lists, permissions, offline, outbox ->
            ShoppingHistoryUiState(
                suggestions = suggestions,
                lists = lists,
                permissions = permissions,
                offline = offline,
                outbox = outbox,
            )
        }

    val uiState: StateFlow<ShoppingHistoryUiState> =
        combine(loaded, removal.hidden) { state, removed ->
            state.copy(suggestions = state.suggestions.mapContent { it.withoutHistory(removed) })
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ShoppingHistoryUiState())

    /** Pull to refresh and "Try again". */
    suspend fun refresh() = repository.refreshSuggestions()

    /** "Add to the list": as it was last bought. */
    fun onAdd(
        suggestion: Suggestion,
        list: ShoppingList,
    ) = changes.addItem(repository, list, newItemOf(suggestion), mayUndo = !uiState.value.needsConnection)

    /** Stars the name, or unstars its favourite. */
    fun onToggleFavourite(suggestion: Suggestion) = changes.toggleFavourite(repository, suggestion.name, suggestion.favouriteId)

    /** "Remove from the history": a favourite of the same name stays. */
    fun onRemove(suggestion: Suggestion) {
        val historyId = suggestion.historyId ?: return
        removal.remove(setOf(historyId), NoticeText.Words(Res.string.shopping_list_history_screen_removed, suggestion.name)) {
            repository.removeHistoryEntry(historyId)
        }
    }

    /** The member left the screen: a removal still waiting for its snackbar goes now. */
    fun onLeave() = removal.sendWaiting()

    override fun onCleared() = removal.sendWaiting()

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** These without the history entries [removed]: only a favourite stays, as never bought. */
private fun List<Suggestion>.withoutHistory(removed: Set<String>): List<Suggestion> =
    mapNotNull { suggestion ->
        when {
            suggestion.historyId !in removed -> suggestion
            suggestion.favourite -> suggestion.copy(historyId = null, timesBought = 0, lastBoughtAt = null)
            else -> null
        }
    }

data class ShoppingHistoryUiState(
    val suggestions: LoadState<List<Suggestion>> = LoadState.Loading,
    val lists: LoadState<ListsScreenData> = LoadState.Loading,
    val permissions: ShoppingPermissions = ShoppingPermissions.None,
    /** The phone is offline. */
    val offline: Boolean = false,
    val outbox: OutboxStatus = OutboxStatus(),
) {
    private val listsData: ListsScreenData? get() = (lists as? LoadState.Content)?.data

    val fromOfflineCopy: Boolean get() = listsData?.fromOfflineCopy == true

    /** Starring and removing are away: offline, or while the server can't be reached. */
    val needsConnection: Boolean get() = offline || fromOfflineCopy

    /** The lists a name can be added to, in the lists screen's order; null until they load. */
    val addingTo: List<ShoppingList>? get() = listsData?.let { currentLists(it.lists).filter(permissions::mayChangeItems) }

    val all: List<Suggestion> get() = (suggestions as? LoadState.Content)?.data.orEmpty()

    val favourites: List<Suggestion> get() = all.filter { it.favourite }

    /** What was bought and isn't a favourite, the last bought first. */
    val boughtLately: List<Suggestion> get() = all.filterNot { it.favourite }.sortedByDescending { it.lastBoughtAt }
}
