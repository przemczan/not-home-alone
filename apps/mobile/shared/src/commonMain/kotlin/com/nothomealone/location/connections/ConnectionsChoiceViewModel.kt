package com.nothomealone.location.connections

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.data.ConnectionsChoiceRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Whether connections may know which ticked places the member is at or, for a Parent, [childId] is, a Child without control
 * (docs/integrations/decisions/0008-places-for-connections.md#the-choice). A change shows at once while it is saved, and
 * goes back when it couldn't be, which [ConnectionsChoiceUiState.failure] says. A member's own first yes is given in its
 * offer ([com.nothomealone.location.setup.SetupPurpose.ConnectionsOffer]), which says what it covers.
 */
class ConnectionsChoiceViewModel(
    private val repository: ConnectionsChoiceRepository,
    private val childId: String? = null,
    /** The server refused a change: someone else may decide now. */
    private val onRefused: suspend () -> Unit = {},
) : ViewModel() {
    private val local = MutableStateFlow(LocalState())

    val uiState: StateFlow<ConnectionsChoiceUiState> =
        combine(repository.choice(childId), local) { loaded, local ->
            ConnectionsChoiceUiState(
                choice = loaded.mapContent { choice -> choice?.with(local.saving) },
                busy = local.saving != null,
                failure = local.failure,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ConnectionsChoiceUiState())

    /** "Try again" when it couldn't load. */
    suspend fun refresh() = repository.refresh(childId)

    /** What connections are told now, read again while it shows: no live event tells of the member's own positions. */
    suspend fun readAgain() {
        if (uiState.value.known != null) refresh()
    }

    /** The panel closed: what couldn't be saved there isn't said the next time. */
    fun onClosed() = local.update { it.copy(failure = null) }

    /** The choice made [on] or off, unless a change is on its way or a Parent decides. */
    fun onChange(on: Boolean) {
        val choice = uiState.value.known ?: return
        if (local.value.saving != null || (childId == null && choice.parentDecides)) return
        local.value = LocalState(saving = on)
        viewModelScope.launch {
            try {
                repository.setMayKnow(on, childId)
                local.value = LocalState()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failed: Exception) {
                local.value = LocalState(failure = failed)
                if (failed is ApiProblemException) {
                    refresh()
                    onRefused()
                }
            }
        }
    }

    private data class LocalState(
        /** The choice on its way to the server, shown as made. */
        val saving: Boolean? = null,
        /** Why the last change couldn't be saved. */
        val failure: Exception? = null,
    )

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** The choice as it is with [saving] made; what connections are told then is known once the server answers. */
private fun ConnectionsChoice.with(saving: Boolean?): ConnectionsChoice =
    if (saving == null || saving == mayKnow) {
        this
    } else {
        // The member's own yes covers sending without sharing, so it isn't shown as an earlier one meanwhile.
        copy(
            mayKnow = saving,
            withoutSharing = saving && !parentDecides,
            places = places.map { it.copy(told = null) },
            unknownBecause = null,
        )
    }

data class ConnectionsChoiceUiState(
    /** Content of null where there is no such choice, as on an older server: nothing of it shows. */
    val choice: LoadState<ConnectionsChoice?> = LoadState.Loading,
    /** A change is on its way. */
    val busy: Boolean = false,
    /** Why the last change couldn't be saved; the choice is still as it was. */
    val failure: Exception? = null,
) {
    /** The choice once loaded, where there is one. */
    val known: ConnectionsChoice? get() = (choice as? LoadState.Content)?.data

    /** Whether a way to the choice shows: not until it is known that there is one, unless it couldn't load. */
    val offered: Boolean get() = known != null || choice is LoadState.Error
}
