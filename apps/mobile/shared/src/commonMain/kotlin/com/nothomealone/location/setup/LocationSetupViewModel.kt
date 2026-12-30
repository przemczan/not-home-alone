package com.nothomealone.location.setup

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.turnon.TurnOnChoice
import com.nothomealone.location.turnon.TurnOnModel
import com.nothomealone.location.turnon.TurnOnUiState
import com.nothomealone.location.turnon.WhoWillSee
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * The steps of the permission set-up, one at a time, each explained before Android asks: the steps the phone needed when the screen
 * opened, in their order, each skipped once it is no longer needed. The phone starts sending as soon as location is
 * granted, so it runs even if the member leaves before the last step; without location the steps end there, as none
 * after it can help, and "Sharing may stop" or the reminder itself names what is missing.
 *
 * An offer ([SetupPurpose.offer]) sends nothing until the member says yes to it, which [saveYes] saves first.
 */
class LocationSetupViewModel(
    private val phone: PhoneSetup,
    private val purpose: SetupPurpose,
    /** Starts sending for the [purpose]: Android lets the app. False where nothing needs the location now. */
    private val startSending: (phoneSends: Boolean) -> Unit,
    /** Saves on the server that the member allows what the [purpose] offers. */
    private val saveYes: suspend () -> Unit,
    /** A Child without control can't say "Not now" to location, and is told their Parents see them. */
    childWithoutControl: Flow<Boolean>,
    /** What connections would learn, which their offer names; null until it is known. */
    connections: Flow<ConnectionsChoice?>,
    /** Makes the question who will see the member, whose answer is the yes of [SetupPurpose.TurnOn]; null for the others. */
    askTurnOn: ((CoroutineScope) -> TurnOnModel)? = null,
) : ViewModel() {
    private val plan: List<SetupStep>
    private val atStart: PhoneReadiness
    private val walk: MutableStateFlow<Walk>
    private val turnOn: TurnOnModel? = askTurnOn?.invoke(viewModelScope)
    private var phoneSends = true

    init {
        val readiness = phone.read()
        atStart = readiness
        plan = stepsFor(purpose, readiness)
        walk = MutableStateFlow(Walk(index = 0, readiness = readiness))
        // Location is on already, so these are the steps that would else open by themselves ([StepsOnFirstOpen]).
        if (purpose == SetupPurpose.EveryUse) phone.recordStepsOpened(SetupUse.EveryUse)
        // Whether anything needs the location isn't known with the one switch: the phone finds out for itself.
        if (readiness.location && !purpose.offer) startSending(purpose != SetupPurpose.EveryUse)
    }

    val uiState: StateFlow<LocationSetupUiState> =
        combine(walk, childWithoutControl, connections, turnOn?.uiState ?: flowOf(null), ::uiStateOf)
            .stateIn(
                viewModelScope,
                SharingStarted.Eagerly,
                uiStateOf(walk.value, childWithoutControl = false, connections = null, turnOn = turnOn?.uiState?.value),
            )

    private val step: SetupStep? get() = plan.getOrNull(walk.value.index)

    /** Back in the app, such as from the maker's settings: the checklists tick what was changed. */
    fun recheck() = walk.update { it.copy(readiness = phone.read()) }

    /** Continue: Android asks, or the maker's checklist is finished. */
    fun onContinue() =
        act {
            when (step) {
                SetupStep.Location -> {
                    if (purpose.offer) {
                        // Before the yes is known, so the steps don't open by themselves for it on top of these.
                        phone.recordStepsOpened(purpose.use)
                        if (turnOn == null) saveYes() else phoneSends = turnOn.turnOn()
                    }
                    askLocation()
                }

                SetupStep.Background -> {
                    phone.requestBackground()
                }

                SetupStep.Battery -> {
                    askBattery()
                }

                SetupStep.Maker -> {
                    phone.finishMakerChecklist()
                }

                SetupStep.PhysicalActivity -> {
                    phone.requestPhysicalActivity()
                }

                null -> {}
            }
        }

    /** "Not now", "No thanks", "Later" or "Skip": without location the steps end, else the next one shows. */
    fun onLater() =
        act {
            when (step) {
                SetupStep.Location -> {
                    walk.update { it.copy(index = plan.size) }
                }

                SetupStep.PhysicalActivity -> {
                    phone.declinePhysicalActivity()
                }

                else -> {}
            }
        }

    /** Open on battery optimisation: Android asks, and the step stays. */
    fun onOpenBatteryOptimisation() = act(moveOn = false) { phone.requestBatteryOptimisationOff() }

    /** Open on "Pause app activity if unused": its page in Android's settings, and the step stays. */
    fun onOpenUnusedAppRestrictions() = act(moveOn = false) { phone.openUnusedAppRestrictions() }

    /** Open on a setting of the maker's checklist. */
    fun onOpen(setting: MakerSetting) = phone.openMakerSetting(setting)

    /** "Try again" when who sees the member couldn't load. */
    fun onRetryTurnOn() {
        turnOn?.uiState?.value?.let { turnOn.ask(it.turnOnFor) }
    }

    fun onPickWhoWillSee(choice: TurnOnChoice) {
        turnOn?.onPick(choice)
    }

    fun onChoosePeople(whoWillSee: WhoWillSee) {
        turnOn?.onChoosePeople(whoWillSee)
    }

    private suspend fun askLocation() {
        if (!phone.read().location) phone.requestLocation()
        if (phone.read().location) startSending(phoneSends) else walk.update { it.copy(index = plan.size) }
    }

    /** Both battery switches in turn, each only while it is still on. */
    private suspend fun askBattery() {
        if (phone.read().batteryOptimised) phone.requestBatteryOptimisationOff()
        if (phone.read().unusedAppRestrictions) phone.openUnusedAppRestrictions()
    }

    /**
     * Runs [work] while the buttons wait, then, with [moveOn], goes to the next step still needed. When [work] fails,
     * such as offline, the step stays and the screen says why.
     */
    private fun act(
        moveOn: Boolean = true,
        work: suspend () -> Unit,
    ) {
        if (walk.value.busy || step == null) return
        walk.update { it.copy(busy = true, failure = null) }
        viewModelScope.launch {
            val failure =
                try {
                    work()
                    null
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (exception: Exception) {
                    exception
                }
            val readiness = phone.read()
            val due = dueSteps(readiness)
            walk.update { now ->
                if (!moveOn || failure != null) return@update Walk(now.index, readiness, failure = failure)
                val next = (now.index + 1 until plan.size).firstOrNull { plan[it] in due } ?: plan.size
                Walk(index = maxOf(next, now.index), readiness = readiness)
            }
        }
    }

    private fun uiStateOf(
        walk: Walk,
        childWithoutControl: Boolean,
        connections: ConnectionsChoice?,
        turnOn: TurnOnUiState?,
    ): LocationSetupUiState =
        LocationSetupUiState(
            step = plan.getOrNull(walk.index),
            number = walk.index + 1,
            count = plan.size,
            atStart = atStart,
            phone = walk.readiness,
            backgroundOption = phone.backgroundOptionLabel(),
            childWithoutControl = childWithoutControl,
            connections = connections,
            turnOn = turnOn,
            busy = walk.busy,
            purpose = purpose,
            failure = walk.failure,
            words = phone.words,
        )

    private data class Walk(
        /** Of the step shown in the plan; past its end once the steps are over. */
        val index: Int,
        val readiness: PhoneReadiness,
        val busy: Boolean = false,
        val failure: Exception? = null,
    )
}

data class LocationSetupUiState(
    /** The step shown; null once the steps are over, when the screen goes back. */
    val step: SetupStep?,
    /** Its number among the [count] steps this phone needed when they began, from 1. */
    val number: Int,
    val count: Int,
    /** What the phone allowed when the steps began: the checklists list what was missing then. */
    val atStart: PhoneReadiness,
    /** What the phone allows now, which the checklists tick. */
    val phone: PhoneReadiness,
    /** How Android names "Allow all the time"; null where the app names it itself. */
    val backgroundOption: String?,
    val childWithoutControl: Boolean,
    /** Android is asking: the buttons wait. */
    val busy: Boolean = false,
    val purpose: SetupPurpose = SetupPurpose.Sharing,
    /** Why the step's last answer couldn't be saved; null while it could. */
    val failure: Exception? = null,
    val words: SetupWords = androidSetupWords,
    /** What connections would learn, for the steps about them; null until it is known. */
    val connections: ConnectionsChoice? = null,
    /** Who will see the member, for the step that turns location on; null for the others. */
    val turnOn: TurnOnUiState? = null,
)
