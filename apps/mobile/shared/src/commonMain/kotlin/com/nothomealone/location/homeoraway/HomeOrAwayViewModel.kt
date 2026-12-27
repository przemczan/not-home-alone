package com.nothomealone.location.homeoraway

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.location.data.HomeOrAwayChoice
import com.nothomealone.location.data.LocationRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * "Connections may know when I'm home", the member's own or, for a Parent, the one of [childId], a Child without control
 * (docs/integrations/home-assistant.md#who-chooses). A change shows at once while it is saved, and goes back when it
 * couldn't be, which [HomeOrAwayUiState.notSaved] says.
 */
class HomeOrAwayViewModel(
    private val repository: LocationRepository,
    private val childId: String? = null,
) : ViewModel() {
    private val local = MutableStateFlow(LocalState())

    val uiState: StateFlow<HomeOrAwayUiState> =
        combine(repository.homeOrAway(childId), local) { loaded, local ->
            HomeOrAwayUiState(
                choice = loaded.mapContent { choice -> choice?.with(local.saving) },
                notSaved = local.refused != null && local.refused != (loaded as? LoadState.Content)?.data?.connectionsMayKnow,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), HomeOrAwayUiState())

    /** "Try again" when it couldn't load. */
    suspend fun refresh() = repository.refreshHomeOrAway(childId)

    /** What connections are told now, read again while it shows: no live event tells of the member's own positions. */
    suspend fun readAgain() {
        if (uiState.value.known != null) refresh()
    }

    /** The panel closed: what couldn't be saved there isn't said the next time. */
    fun onClosed() = local.update { it.copy(refused = null) }

    /** The switch turned [on] or off, unless a change is on its way or a Parent decides. */
    fun onChange(on: Boolean) {
        val choice = uiState.value.known ?: return
        if (local.value.saving != null || (childId == null && choice.parentDecides)) return
        local.value = LocalState(saving = on)
        viewModelScope.launch {
            try {
                repository.setHomeOrAway(on, childId)
                local.value = LocalState()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failed: Exception) {
                local.value = LocalState(refused = on)
                // A refusal may mean that someone else decides now.
                if (failed is ApiProblemException) {
                    refresh()
                    if (childId == null) repository.refreshSharing()
                }
            }
        }
    }

    private data class LocalState(
        /** The choice on its way to the server, shown as made. */
        val saving: Boolean? = null,
        /** The choice last asked for that couldn't be saved. */
        val refused: Boolean? = null,
    )

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** The choice as it is with [saving] made; what connections are told then is known once the server answers. */
private fun HomeOrAwayChoice.with(saving: Boolean?): HomeOrAwayChoice =
    if (saving == null || saving == connectionsMayKnow) this else copy(connectionsMayKnow = saving, state = null, unknownBecause = null)

data class HomeOrAwayUiState(
    /** Content of null where there is no such choice, as on an older server: nothing of it shows. */
    val choice: LoadState<HomeOrAwayChoice?> = LoadState.Loading,
    /** The last change couldn't be saved, and the choice is still as it was. */
    val notSaved: Boolean = false,
) {
    /** The choice once loaded, where there is one. */
    val known: HomeOrAwayChoice? get() = (choice as? LoadState.Content)?.data

    /** Whether a way to the choice shows: not until it is known that there is one, unless it couldn't load. */
    val offered: Boolean get() = known != null || choice is LoadState.Error
}
