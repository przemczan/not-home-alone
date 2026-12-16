package com.nothomealone.shoppinglist.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.shoppinglist.data.ShoppingPermissions
import com.nothomealone.shoppinglist.data.ShoppingRepository
import com.nothomealone.shoppinglist.data.Suggestion
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * The family's favourites and history (design 6.4), as the web's page: a member who may edit stars and
 * unstars names and removes history entries, which asks first, while online. One change at a time.
 */
class ShoppingHistoryViewModel(
    private val repository: ShoppingRepository,
    offlineState: OfflineState,
) : ViewModel() {
    private val progress = MutableStateFlow(HistoryProgress())
    private val noticeChannel = Channel<ShoppingNotice>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ShoppingNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<ShoppingHistoryUiState> =
        combine(
            repository.suggestions,
            repository.permissions,
            offlineState.offline.map { it != null },
            progress,
        ) { suggestions, permissions, offline, progress ->
            ShoppingHistoryUiState(
                suggestions = suggestions,
                permissions = permissions,
                offline = offline,
                busy = progress.busy,
                removing = progress.removing,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ShoppingHistoryUiState())

    /** "Try again". */
    suspend fun refresh() = repository.refreshSuggestions()

    /** The star on a row: stars its name, or unstars its favourite. */
    fun onToggleFavourite(suggestion: Suggestion) {
        val favouriteId = suggestion.favouriteId
        change { if (favouriteId == null) repository.starFavourite(suggestion.name) else repository.unstarFavourite(favouriteId) }
    }

    /** The bin on a history row: the dialog asks first. */
    fun onRemove(suggestion: Suggestion) {
        if (suggestion.historyId != null) progress.update { it.copy(removing = suggestion) }
    }

    fun onRemoveDismissed() {
        progress.update { it.copy(removing = null) }
    }

    fun onRemoveConfirmed() {
        val historyId = progress.value.removing?.historyId ?: return
        progress.update { it.copy(removing = null) }
        change { repository.removeHistoryEntry(historyId) }
    }

    private fun change(action: suspend () -> Unit) {
        if (progress.value.busy) return
        progress.update { it.copy(busy = true) }
        viewModelScope.launch {
            try {
                action()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                noticeChannel.send(ShoppingNotice.Failed(exception))
            } finally {
                progress.update { it.copy(busy = false) }
            }
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

private data class HistoryProgress(
    val busy: Boolean = false,
    val removing: Suggestion? = null,
)

data class ShoppingHistoryUiState(
    val suggestions: LoadState<List<Suggestion>> = LoadState.Loading,
    val permissions: ShoppingPermissions = ShoppingPermissions.None,
    /** The phone is offline: every change is off and says "Needs a connection". */
    val offline: Boolean = false,
    /** A change is on its way to the server. */
    val busy: Boolean = false,
    /** The history entry "Remove … from the history?" asks about. */
    val removing: Suggestion? = null,
) {
    /** Whether the row buttons can be tapped now. */
    val canChange: Boolean get() = !offline && !busy
}
