package com.nothomealone.calendar.ui.event

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.EventScope
import com.nothomealone.calendar.data.MyEventReminders
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.data.ReminderKind
import com.nothomealone.calendar.view.defaultRemindersFor
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.platform.MapsLauncher
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.plus

/** What the event panel says went wrong with an action, as a snackbar. */
enum class EventNotice {
    /** Deleting or sharing failed for no reason of the calendar's own. */
    ActionFailed,

    /** The server refused it: the member may no longer do that. */
    Forbidden,

    /** The event went, or isn't the member's to see any more. */
    NotFound,

    /** Shared already, on another device. */
    AlreadyShared,

    /** No maps app on the phone opens the place. */
    NoMapsApp,

    /** The member's own reminders couldn't be saved. */
    RemindersFailed,
}

/** The actions the event panel sends, one at a time. */
enum class EventAction { Delete, Share, Reminders }

/**
 * One event at [occurrence]: the event, the members who take part as the family draws them, the
 * member's permissions, their own reminders on it and how many comments it has, and Delete, Share, opening the
 * place and changing those reminders. A delete answers [deleted], which closes the panel; a share loads the event
 * again, made shared, through the repository; a change of reminders answers them for the occurrence shown, and
 * applies to every repeat.
 */
class EventViewModel(
    val eventId: String,
    val occurrence: String?,
    private val repository: CalendarRepository,
    membersRepository: MembersRepository,
    permissions: Flow<CalendarPermissions>,
    private val mapsLauncher: MapsLauncher,
    appScope: AppScope,
) : ViewModel() {
    // On the app's job, so closing the panel doesn't cancel a change on its way, but on the screen's thread.
    private val writes: CoroutineScope = appScope + viewModelScope.coroutineContext.minusKey(Job)
    private val pending = MutableStateFlow<EventAction?>(null)
    private val notice = MutableStateFlow<EventNotice?>(null)
    private val deletedChannel = Channel<Unit>(Channel.CONFLATED)

    /** The member deleted the event here: the panel closes. */
    val deleted: Flow<Unit> = deletedChannel.receiveAsFlow()

    val uiState: StateFlow<EventUiState> =
        combine(
            combine(
                repository.event(eventId, occurrence),
                repository.myReminders(eventId, occurrence),
                repository.comments(eventId, occurrence).map { (it as? LoadState.Content)?.data?.size },
                ::Triple,
            ),
            membersRepository.members.map { (it as? LoadState.Content)?.data.orEmpty() },
            permissions,
            pending,
            notice,
        ) { (event, reminders, comments), members, calendarPermissions, action, shownNotice ->
            EventUiState(
                event = event,
                members = members,
                permissions = calendarPermissions,
                reminders = reminders,
                commentCount = comments,
                pending = action,
                notice = shownNotice,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), EventUiState())

    /** The reminders "Use my default" goes back to; null until they load. */
    val defaultReminders: StateFlow<List<ReminderChoice>?> =
        combine(repository.event(eventId, occurrence), repository.reminderSettings, permissions) { event, settings, viewer ->
            val shown = (event as? LoadState.Content)?.data ?: return@combine null
            val defaults = (settings as? LoadState.Content)?.data ?: return@combine null
            defaultRemindersFor(
                settings = defaults,
                kind = if (shown.allDay) ReminderKind.AllDay else ReminderKind.Timed,
                birthday = shown.category == EventCategory.Birthday,
                takingPart = shown.participants.any { it.memberId == viewer.memberId },
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), null)

    /** "Try again" on the event. */
    suspend fun refresh() = repository.refreshEvent(eventId, occurrence)

    /**
     * Deletes [event]: a repeating one's occurrences of [scope], from the one open; [scope] is null for one that
     * doesn't repeat.
     */
    fun onDelete(
        event: CalendarEvent,
        scope: EventScope?,
    ) = run(EventAction.Delete) {
        repository.deleteEvent(event.id, scope, event.occurrence.takeIf { scope != null })
        deletedChannel.send(Unit)
    }

    /** Shares the member's own private event with the family. */
    fun onShare(event: CalendarEvent) = run(EventAction.Share) { repository.shareEvent(event.id) }

    /**
     * Sets the member's own reminders on the event, for every repeat of it; none turns them off. The occurrence
     * shown goes with them, so the answer is for its kind.
     */
    fun onSetReminders(choices: List<ReminderChoice>) =
        run(EventAction.Reminders, EventNotice.RemindersFailed) { repository.setMyReminders(eventId, occurrence, choices) }

    /** Goes back to the member's default reminders on the event. */
    fun onResetReminders() = run(EventAction.Reminders, EventNotice.RemindersFailed) { repository.resetMyReminders(eventId, occurrence) }

    /** Opens [place] in the maps app, or says none is there. */
    fun onOpenPlace(place: String) {
        notice.value = if (mapsLauncher.openPlace(place)) null else EventNotice.NoMapsApp
    }

    /** The panel said the notice, so the same one is said again the next time. */
    fun onNoticeShown() {
        notice.value = null
    }

    private fun run(
        action: EventAction,
        failed: EventNotice = EventNotice.ActionFailed,
        send: suspend () -> Unit,
    ) {
        if (pending.value != null) return
        pending.value = action
        notice.value = null
        writes.launch {
            try {
                send()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                notice.value = noticeOf(error, failed)
            } finally {
                pending.value = null
            }
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class EventUiState(
    val event: LoadState<CalendarEvent> = LoadState.Loading,
    val members: List<Member> = emptyList(),
    val permissions: CalendarPermissions = CalendarPermissions.None,
    /** The member's own reminders on the event, at the occurrence shown. */
    val reminders: LoadState<MyEventReminders> = LoadState.Loading,
    /** How many comments the occurrence has; null until they load. */
    val commentCount: Int? = null,
    val pending: EventAction? = null,
    val notice: EventNotice? = null,
)

/**
 * The notice for an action the server refused, as the web's eventErrorText reads its problem; [failed] for any
 * other failure.
 */
private fun noticeOf(
    error: Exception,
    failed: EventNotice,
): EventNotice {
    val problem = (error as? ApiProblemException)?.problem ?: return failed
    return when {
        problem.type == ALREADY_SHARED_PROBLEM -> EventNotice.AlreadyShared
        problem.status == HttpStatusCode.Forbidden.value -> EventNotice.Forbidden
        problem.status == HttpStatusCode.NotFound.value -> EventNotice.NotFound
        else -> failed
    }
}

/** packages/contracts/src/problem.ts: sharing an event that is shared already. */
private const val ALREADY_SHARED_PROBLEM = "/problems/event-already-shared"
