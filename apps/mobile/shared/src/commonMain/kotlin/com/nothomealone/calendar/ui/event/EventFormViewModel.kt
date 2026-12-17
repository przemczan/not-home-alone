package com.nothomealone.calendar.ui.event

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.CalendarEventChanges
import com.nothomealone.calendar.data.CalendarParticipant
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.EventFormError
import com.nothomealone.calendar.data.EventFormException
import com.nothomealone.calendar.data.EventScope
import com.nothomealone.calendar.view.EventDraft
import com.nothomealone.calendar.view.EventDraftProblem
import com.nothomealone.calendar.view.NewEventStart
import com.nothomealone.calendar.view.asksScope
import com.nothomealone.calendar.view.changeScopes
import com.nothomealone.calendar.view.changesFor
import com.nothomealone.calendar.view.changesOf
import com.nothomealone.calendar.view.eventDraftOf
import com.nothomealone.calendar.view.hasChangesFrom
import com.nothomealone.calendar.view.isEmpty
import com.nothomealone.calendar.view.newEventDraft
import com.nothomealone.calendar.view.newEventOf
import com.nothomealone.calendar.view.problems
import com.nothomealone.calendar.view.withPrivate
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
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
import kotlin.time.Clock

/** What the event form opens for (design 10.7). */
sealed interface EventFormRequest {
    /**
     * A new event: from New event, with no [start], or from a day tapped on the Month view or an empty hour on
     * the Week and Day views, which [start] holds on the family's wall clock.
     */
    data class New(
        val start: NewEventStart? = null,
    ) : EventFormRequest

    /** [event], at the occurrence it was opened at, to edit. */
    data class Edit(
        val event: CalendarEvent,
    ) : EventFormRequest
}

/** A save of a repeating event, asking which occurrences its [changes] are for, from [scopes] (design 10.8). */
data class ScopeQuestion(
    val changes: CalendarEventChanges,
    val scopes: List<EventScope>,
)

/** What a field of the form shows as its error: a problem found before sending, or the server's refusal. */
enum class EventFieldError { NeedsTitle, EndsBeforeStart, RepeatNotOnStart, BirthYearNotAllowed, ParticipantNotAllowed }

/**
 * The event form (design 10.7) for [request], as the web's event-form.tsx: the draft, the checks made before
 * sending, the save, and the scope a change of a repeating event asks for. A new event starts in [familyZone],
 * at the next whole hour of [clock] unless picked. Saving answers the event the server returns through
 * [saved]; a form the server refuses shows on its field, any other failure as "couldn't be saved".
 */
class EventFormViewModel(
    val request: EventFormRequest,
    private val repository: CalendarRepository,
    membersRepository: MembersRepository,
    permissions: Flow<CalendarPermissions>,
    private val familyZone: String,
    clock: Clock,
) : ViewModel() {
    private val initial: EventDraft =
        when (request) {
            is EventFormRequest.New -> newEventDraft(clock.now(), familyZone, request.start)
            is EventFormRequest.Edit -> eventDraftOf(request.event, familyZone)
        }
    private val form = MutableStateFlow(FormState(draft = initial))
    private val memberId = MutableStateFlow<String?>(null)
    private val savedChannel = Channel<CalendarEvent>(Channel.CONFLATED)

    /** The event as saved, or as it was when nothing changed: the form closes and the host shows it. */
    val saved: Flow<CalendarEvent> = savedChannel.receiveAsFlow()

    val uiState: StateFlow<EventFormUiState> =
        combine(
            form,
            repository.participants.map { (it as? LoadState.Content)?.data.orEmpty() },
            membersRepository.members.map { (it as? LoadState.Content)?.data.orEmpty() },
            permissions,
        ) { state, participants, members, calendarPermissions ->
            memberId.value = calendarPermissions.memberId
            uiStateOf(state, participantOptions(participants, state.draft), members, calendarPermissions.memberId)
        }.stateIn(
            viewModelScope,
            SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS),
            uiStateOf(form.value, emptyList(), emptyList(), null),
        )

    /** Changes the draft; the server's refusal of the last save no longer stands once the member changes anything. */
    fun onDraftChange(change: EventDraft.() -> EventDraft) {
        form.update { state ->
            val next = state.draft.change()
            if (next == state.draft) state else state.copy(draft = next, serverError = null, saveFailed = false)
        }
    }

    /** Private, on a new event: nobody but the member takes part in it. */
    fun onPrivateChange(private: Boolean) {
        val member = memberId.value ?: return
        onDraftChange { withPrivate(private, member) }
    }

    /**
     * Save, or Make the event: shows the draft's problems on their fields instead while it has any. A change of
     * a repeating event asks its scope first; an edit that changed nothing closes the form.
     */
    fun onSave() {
        val state = form.value
        if (state.saving) return
        form.update { it.copy(submitted = true) }
        if (state.draft.problems().isNotEmpty()) return
        when (request) {
            is EventFormRequest.New -> send { repository.createEvent(newEventOf(state.draft)) }
            is EventFormRequest.Edit -> saveChanges(request.event, state.draft)
        }
    }

    /** The scope dialog's Save, with the scope chosen. */
    fun onScopeChosen(scope: EventScope) {
        val event = (request as? EventFormRequest.Edit)?.event ?: return
        val question = form.value.asking ?: return
        send { repository.changeEvent(event.id, changesFor(scope, question.changes), scope, event.occurrence) }
    }

    /** The scope dialog's Cancel: back to the form, nothing saved. */
    fun onScopeDismissed() {
        form.update { it.copy(asking = null) }
    }

    private fun saveChanges(
        event: CalendarEvent,
        draft: EventDraft,
    ) {
        val changes = changesOf(event, draft)
        when {
            changes.isEmpty -> savedChannel.trySend(event)
            asksScope(event) -> form.update { it.copy(asking = ScopeQuestion(changes, changeScopes(event, draft, changes))) }
            else -> send { repository.changeEvent(event.id, changes, scope = null, occurrence = null) }
        }
    }

    private fun send(save: suspend () -> CalendarEvent) {
        form.update { it.copy(saving = true, serverError = null, saveFailed = false) }
        viewModelScope.launch {
            try {
                savedChannel.send(save())
                form.update { it.copy(saving = false, asking = null) }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (refused: EventFormException) {
                form.update { it.copy(saving = false, asking = null, serverError = refused.error) }
            } catch (_: Exception) {
                form.update { it.copy(saving = false, asking = null, saveFailed = true) }
            }
        }
    }

    private fun uiStateOf(
        state: FormState,
        participants: List<CalendarParticipant>,
        members: List<Member>,
        memberId: String?,
    ): EventFormUiState =
        EventFormUiState(
            draft = state.draft,
            isNew = request is EventFormRequest.New,
            hasChanges = state.draft.hasChangesFrom(initial),
            errors = errorsOf(state),
            saveFailed = state.saveFailed,
            saving = state.saving,
            asking = state.asking,
            participants = participants,
            members = members,
            memberId = memberId,
            familyZone = familyZone,
        )

    /**
     * The members who may take part, and anyone the event names who no longer may, so the chips never hide
     * someone taking part; the server says why when it is saved.
     */
    private fun participantOptions(
        participants: List<CalendarParticipant>,
        draft: EventDraft,
    ): List<CalendarParticipant> {
        val named = (request as? EventFormRequest.Edit)?.event?.participants.orEmpty()
        val missing =
            named
                .filter { it.memberId in draft.participantIds && participants.none { option -> option.memberId == it.memberId } }
                .map { CalendarParticipant(it.memberId, it.displayName) }
        return participants + missing
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** The form's own state: the draft and how its last save went. */
private data class FormState(
    val draft: EventDraft,
    /** Whether Save was tapped, after which a missing title shows. */
    val submitted: Boolean = false,
    val serverError: EventFormError? = null,
    val saveFailed: Boolean = false,
    val saving: Boolean = false,
    val asking: ScopeQuestion? = null,
)

/**
 * The fields' errors: the end and the year of birth as soon as they are wrong, the title once Save was
 * tapped, and the server's refusal on its field.
 */
private fun errorsOf(state: FormState): Set<EventFieldError> {
    val problems = state.draft.problems()
    val server = state.serverError
    return buildSet {
        if (state.submitted && EventDraftProblem.NeedsTitle in problems) add(EventFieldError.NeedsTitle)
        if (EventDraftProblem.EndsBeforeStart in problems || server == EventFormError.EndsBeforeStart) add(EventFieldError.EndsBeforeStart)
        if (EventDraftProblem.BirthYearNotAllowed in problems || server == EventFormError.BirthYearNotAllowed) {
            add(EventFieldError.BirthYearNotAllowed)
        }
        if (server == EventFormError.RepeatNotOnStart) add(EventFieldError.RepeatNotOnStart)
        if (server == EventFormError.ParticipantNotAllowed) add(EventFieldError.ParticipantNotAllowed)
    }
}

data class EventFormUiState(
    val draft: EventDraft,
    val isNew: Boolean,
    /** Whether the member changed anything since the form opened, so closing asks first. */
    val hasChanges: Boolean = false,
    val errors: Set<EventFieldError> = emptySet(),
    /** The last save failed for no reason of the form's own. */
    val saveFailed: Boolean = false,
    val saving: Boolean = false,
    /** The scope a save of a repeating event asks for, while it asks. */
    val asking: ScopeQuestion? = null,
    /** Who may take part, as the chips offer them. */
    val participants: List<CalendarParticipant> = emptyList(),
    val members: List<Member> = emptyList(),
    /** The member filling the form, who alone takes part in their private event. */
    val memberId: String? = null,
    /** The family's zone, which the time zone sheet offers first. */
    val familyZone: String = "",
)
