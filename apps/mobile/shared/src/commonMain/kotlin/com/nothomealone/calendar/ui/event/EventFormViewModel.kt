package com.nothomealone.calendar.ui.event

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.CalendarEventChanges
import com.nothomealone.calendar.data.CalendarParticipant
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.CalendarReminderSettings
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.EventFormError
import com.nothomealone.calendar.data.EventFormException
import com.nothomealone.calendar.data.EventScope
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.data.ReminderKind
import com.nothomealone.calendar.view.EventDraft
import com.nothomealone.calendar.view.EventDraftProblem
import com.nothomealone.calendar.view.NewEventStart
import com.nothomealone.calendar.view.asksScope
import com.nothomealone.calendar.view.changeScopes
import com.nothomealone.calendar.view.changesFor
import com.nothomealone.calendar.view.changesOf
import com.nothomealone.calendar.view.defaultRemindersFor
import com.nothomealone.calendar.view.eventDraftOf
import com.nothomealone.calendar.view.hasChangesFrom
import com.nothomealone.calendar.view.isEmpty
import com.nothomealone.calendar.view.newEventDraft
import com.nothomealone.calendar.view.newEventOf
import com.nothomealone.calendar.view.problems
import com.nothomealone.calendar.view.wallClockIn
import com.nothomealone.calendar.view.withPrivate
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.ResolvedLink
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.time.familyTimeZoneOf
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
import kotlinx.datetime.LocalDate
import kotlin.time.Clock

/** What the event form opens for. */
sealed interface EventFormRequest {
    /**
     * A new event: from New event, with no [start] while today is picked, or with [start] on the family's wall
     * clock, from New event on a day picked on the calendar or an empty hour tapped on the Week and Day views. A
     * [category] given starts it in that category, as "Add birthday" starts a Birthday, all day and every year.
     */
    data class New(
        val start: NewEventStart? = null,
        val category: EventCategory? = null,
        /** Its name, given before the form opened. */
        val title: String = "",
        /**
         * Whether the member typed [title], as in the dock, so closing the form asks before it is lost. One taken from
         * something that stays, such as a poll's question, loses nothing.
         */
        val titleTyped: Boolean = true,
    ) : EventFormRequest

    /** [event], at the occurrence it was opened at, to edit. */
    data class Edit(
        val event: CalendarEvent,
    ) : EventFormRequest
}

/** A save of a repeating event, asking which occurrences its [changes] are for, from [scopes]. */
data class ScopeQuestion(
    val changes: CalendarEventChanges,
    val scopes: List<EventScope>,
)

/** What a field of the form shows as its error: a problem found before sending, or the server's refusal. */
enum class EventFieldError {
    NeedsTitle,
    EndsBeforeStart,
    RepeatNotOnStart,
    BirthYearNotAllowed,
    ParticipantNotAllowed,

    /** The place picked can't be any more. */
    PlaceLinkNotAvailable,
}

/**
 * The event form for [request], as the web's event-form.tsx: the draft, the checks made before
 * sending, the save, and the scope a change of a repeating event asks for. A new event starts in [familyZone],
 * at the next whole hour of [clock] unless picked. Saving answers the event the server returns through
 * [saved]; a form the server refuses shows on its field, any other failure as "couldn't be saved".
 *
 * A new event also offers the member's own reminders on it, which start as the default their settings give
 * them; once made, the event gets the ones they chose, only when they differ from that default. They are the
 * member's alone: everyone else taking part gets their own default.
 */
class EventFormViewModel(
    val request: EventFormRequest,
    private val repository: CalendarRepository,
    membersRepository: MembersRepository,
    permissions: Flow<CalendarPermissions>,
    private val familyZone: String,
    val clock: Clock,
) : ViewModel() {
    private val initial: EventDraft =
        when (request) {
            is EventFormRequest.New -> newEventDraft(clock.now(), familyZone, request.start, request.category, request.title)
            is EventFormRequest.Edit -> eventDraftOf(request.event, familyZone)
        }

    /** The draft with nothing of the member's in it, so a name they typed in the dock before counts as a change. */
    private val untouched: EventDraft = if (request is EventFormRequest.New && request.titleTyped) initial.copy(title = "") else initial
    private val today: LocalDate = wallClockIn(clock.now(), familyTimeZoneOf(familyZone)).date
    private val form = MutableStateFlow(FormState(draft = initial))
    private val memberId = MutableStateFlow<String?>(null)
    private val reminderSettings = MutableStateFlow<CalendarReminderSettings?>(null)
    private val savedChannel = Channel<CalendarEvent>(Channel.CONFLATED)

    /** The event as saved, or as it was when nothing changed: the form closes and the host shows it. */
    val saved: Flow<CalendarEvent> = savedChannel.receiveAsFlow()

    val uiState: StateFlow<EventFormUiState> =
        combine(
            form,
            repository.participants.map { (it as? LoadState.Content)?.data.orEmpty() },
            membersRepository.members.map { (it as? LoadState.Content)?.data.orEmpty() },
            permissions,
            repository.reminderSettings.map { (it as? LoadState.Content)?.data },
        ) { state, participants, members, calendarPermissions, settings ->
            memberId.value = calendarPermissions.memberId
            reminderSettings.value = settings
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
            when {
                next == state.draft -> state

                // All day changes the reminders offered, so the chosen ones go back to the default of the new kind.
                next.allDay != state.draft.allDay -> state.copy(draft = next, reminders = null, serverError = null, saveFailed = false)

                else -> state.copy(draft = next, serverError = null, saveFailed = false)
            }
        }
    }

    /** The member's own reminders on a new event, as chosen. */
    fun onRemindersChange(reminders: List<ReminderChoice>) {
        form.update { it.copy(reminders = reminders) }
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
            is EventFormRequest.New -> {
                send {
                    repository.createEvent(newEventOf(state.draft)).also { created -> saveReminders(created, state) }
                }
            }

            is EventFormRequest.Edit -> {
                saveChanges(request.event, state.draft)
            }
        }
    }

    /** The scope question's button, with the scope chosen. */
    fun onScopeChosen(scope: EventScope) {
        val event = (request as? EventFormRequest.Edit)?.event ?: return
        if (form.value.saving) return
        val question = form.value.asking ?: return
        send { repository.changeEvent(event.id, changesFor(scope, question.changes), scope, event.occurrence) }
    }

    /** Back from the scope question: back to the form, nothing saved. */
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

    /**
     * The reminders the member chose on the event they made, when they differ from their default. The event is
     * made by then, so a failure here closes the form all the same; the event's panel then shows what they get.
     */
    private suspend fun saveReminders(
        created: CalendarEvent,
        state: FormState,
    ) {
        if (!state.remindersChanged()) return
        try {
            repository.setMyReminders(created.id, created.occurrence, state.reminders.orEmpty())
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // The event stands; its panel shows the reminders it gives.
        }
    }

    /** Whether the member chose reminders other than the ones their default gives them on the draft. */
    private fun FormState.remindersChanged(): Boolean = reminders != null && reminders != defaultReminders(draft)

    /** The reminders the member's settings give them on [draft] made as it is. */
    private fun defaultReminders(draft: EventDraft): List<ReminderChoice> {
        val settings = reminderSettings.value ?: return emptyList()
        return defaultRemindersFor(
            settings = settings,
            kind = draft.reminderKind,
            birthday = draft.category == EventCategory.Birthday,
            takingPart = memberId.value in draft.participantIds,
        )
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
            hasChanges = state.draft.hasChangesFrom(untouched) || state.remindersChanged(),
            errors = errorsOf(state),
            saveFailed = state.saveFailed,
            saving = state.saving,
            asking = state.asking,
            participants = participants,
            members = members,
            memberId = memberId,
            familyZone = familyZone,
            today = today,
            reminders = state.reminders ?: defaultReminders(state.draft),
            eventPlaceLink = (request as? EventFormRequest.Edit)?.event?.placeLink,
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
    /** The member's own reminders on a new event, as chosen. */
    val reminders: List<ReminderChoice>? = null,
)

/** The kind of reminders [this] offers. */
private val EventDraft.reminderKind: ReminderKind get() = if (allDay) ReminderKind.AllDay else ReminderKind.Timed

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
        if (server == EventFormError.PlaceLinkNotAvailable) add(EventFieldError.PlaceLinkNotAvailable)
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
    /** The family's zone, which the time zones start with. */
    val familyZone: String = "",
    /** Today in the family's zone, which days are told from. */
    val today: LocalDate,
    /** The member's own reminders on a new event: as chosen, else the ones their default gives them. */
    val reminders: List<ReminderChoice> = emptyList(),
    /** The place link of the event edited, as the member sees it now; null for a new event or one without. */
    val eventPlaceLink: ResolvedLink? = null,
) {
    /** The kind of reminders the event offers. */
    val reminderKind: ReminderKind get() = draft.reminderKind
}
