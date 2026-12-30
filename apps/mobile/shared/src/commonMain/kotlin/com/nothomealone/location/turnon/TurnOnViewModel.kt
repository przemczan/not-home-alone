package com.nothomealone.location.turnon

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.location.LocationSetupRoute
import com.nothomealone.location.LocationTurnOnRoute
import com.nothomealone.location.setup.PhoneSetup
import com.nothomealone.location.setup.dueSteps
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * The way to turn location on from any screen: in a panel over it on a phone that allows location all the time, else in
 * the first step of the permission set-up, which comes with the disclosure
 * (docs/location/decisions/0012-one-location-switch.md#turning-on).
 */
class TurnOnViewModel(
    models: TurnOnModels,
    private val phone: PhoneSetup,
    /** Location is on: starts the phone's sending, where it has something to send for. */
    private val turnedOn: (phoneSends: Boolean) -> Unit,
) : ViewModel() {
    private val model = models.modelIn(viewModelScope)
    private val saving = MutableStateFlow(Saving())
    private val routes = Channel<Any>(Channel.BUFFERED)

    /** The panel's question; null while it isn't asked here. */
    val uiState: StateFlow<TurnOnPanelUiState?> =
        combine(model.uiState, saving) { asked, saving -> asked?.let { TurnOnPanelUiState(it, saving.busy, saving.failure) } }
            .stateIn(viewModelScope, SharingStarted.Eagerly, null)

    /** The screens to push: the step that asks instead of the panel, or the steps still due after it. */
    val toPush: Flow<Any> = routes.receiveAsFlow()

    fun ask(turnOnFor: TurnOnFor) {
        val readiness = phone.read()
        if (readiness.location && readiness.background) {
            saving.value = Saving()
            model.ask(turnOnFor)
        } else {
            routes.trySend(LocationTurnOnRoute(turnOnFor))
        }
    }

    /** "Not now" and Back: nothing is saved. */
    fun onNotNow() {
        if (!saving.value.busy) model.close()
    }

    fun onRetry() {
        model.uiState.value?.let { model.ask(it.turnOnFor) }
    }

    fun onPick(choice: TurnOnChoice) = model.onPick(choice)

    fun onChoosePeople(whoWillSee: WhoWillSee) = model.onChoosePeople(whoWillSee)

    fun onTurnOn() {
        if (saving.value.busy || model.uiState.value?.whoWillSee == null) return
        saving.value = Saving(busy = true)
        viewModelScope.launch {
            try {
                turnedOn(model.turnOn())
                model.close()
                if (dueSteps(phone.read()).isNotEmpty()) routes.send(LocationSetupRoute(everyUse = true))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                saving.update { it.copy(failure = exception) }
            } finally {
                saving.update { it.copy(busy = false) }
            }
        }
    }

    private data class Saving(
        val busy: Boolean = false,
        val failure: Exception? = null,
    )
}

data class TurnOnPanelUiState(
    val asked: TurnOnUiState,
    val busy: Boolean = false,
    /** Why the last answer couldn't be saved; null while it could. */
    val failure: Exception? = null,
)
