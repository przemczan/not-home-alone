package com.nothomealone.location.turnon

import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.sharing.YourSharing
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * The question before location turns on while it is asked, and the member's answer to it: for the first step of the
 * permission set-up and for the panel on a phone that allows location already. It lives in [scope], the view model's.
 */
class TurnOnModel(
    private val turnOnLocation: TurnOnLocation,
    private val sharing: Flow<LoadState<YourSharing>>,
    /** How many reminders about the member need their location; 0 until that is known. */
    private val reminders: Flow<Int>,
    /** What integrations may know; null until that is known, and where there is no such choice. */
    private val integrations: Flow<ConnectionsChoice?>,
    private val scope: CoroutineScope,
) {
    private val state = MutableStateFlow<TurnOnUiState?>(null)
    private var asking: Job? = null

    /** Null while nothing is asked. */
    val uiState: StateFlow<TurnOnUiState?> = state.asStateFlow()

    /** Asks, once the member's sharing is in; again after it couldn't load. */
    fun ask(turnOnFor: TurnOnFor) {
        asking?.cancel()
        state.value = TurnOnUiState(turnOnFor)
        asking =
            scope.launch {
                val loaded = sharing.first { it != LoadState.Loading }
                if (loaded !is LoadState.Content) {
                    state.update { it?.copy(loadFailed = true) }
                    return@launch
                }
                combine(reminders, integrations) { count, choice -> TurnOnQuestion(turnOnFor, loaded.data, count, choice) }
                    .collect { question -> state.update { it?.copy(question = question) } }
            }
    }

    /** "Not now", Back, or answered. */
    fun close() {
        asking?.cancel()
        state.value = null
    }

    fun onPick(choice: TurnOnChoice) = state.update { it?.copy(picked = choice) }

    /** "Choose people" opened, or one of them turned on or off there. */
    fun onChoosePeople(whoWillSee: WhoWillSee) = state.update { it?.copy(chosenOneByOne = whoWillSee) }

    /**
     * Saves the answer, and returns whether the phone has something to send for now. Fails as the server does, with
     * location left as it was.
     */
    suspend fun turnOn(): Boolean {
        val asked = checkNotNull(state.value) { "Nothing is asked." }
        val question = checkNotNull(asked.question) { "The question isn't known yet." }
        val whoWillSee = checkNotNull(asked.whoWillSee)
        if (!question.isAlready(whoWillSee)) turnOnLocation.turnOn(asked.turnOnFor, whoWillSee)
        return question.phoneSends(whoWillSee)
    }
}

data class TurnOnUiState(
    val turnOnFor: TurnOnFor,
    /** Null until the member's sharing is in: nobody turns location on before it says who will see them. */
    val question: TurnOnQuestion? = null,
    val loadFailed: Boolean = false,
    /** The way picked; null while it is still the one picked first. */
    val picked: TurnOnChoice? = null,
    /** Whom the member chose under "Choose people"; null until they open it. */
    val chosenOneByOne: WhoWillSee? = null,
) {
    val whoWillSee: WhoWillSee?
        get() = chosenOneByOne ?: question?.let { it.whoWillSee(picked ?: it.pickedFirst) }
}
