package com.nothomealone.calendar.ui.event

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.EventScope
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.platform.MapsLauncher
import io.ktor.http.HttpStatusCode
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
import kotlinx.coroutines.launch

/** What the event sheet says went wrong with an action, in its place of the sheet. */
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
}

/** The actions the event sheet sends, one at a time. */
enum class EventAction { Delete, Share }

/**
 * One event at [occurrence] (design 10.6): the event, the members who take part as the family draws them, the
 * member's permissions, and Delete, Share and opening the place. A delete answers [deleted], which closes the
 * sheet; a share loads the event again, made shared, through the repository.
 */
class EventViewModel(
    val eventId: String,
    val occurrence: String?,
    private val repository: CalendarRepository,
    membersRepository: MembersRepository,
    permissions: Flow<CalendarPermissions>,
    private val mapsLauncher: MapsLauncher,
) : ViewModel() {
    private val pending = MutableStateFlow<EventAction?>(null)
    private val notice = MutableStateFlow<EventNotice?>(null)
    private val deletedChannel = Channel<Unit>(Channel.CONFLATED)

    /** The member deleted the event here: the sheet closes. */
    val deleted: Flow<Unit> = deletedChannel.receiveAsFlow()

    val uiState: StateFlow<EventUiState> =
        combine(
            repository.event(eventId, occurrence),
            membersRepository.members.map { (it as? LoadState.Content)?.data.orEmpty() },
            permissions,
            pending,
            notice,
        ) { event, members, calendarPermissions, action, shownNotice ->
            EventUiState(event = event, members = members, permissions = calendarPermissions, pending = action, notice = shownNotice)
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), EventUiState())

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

    /** Opens [place] in the maps app, or says none is there. */
    fun onOpenPlace(place: String) {
        notice.value = if (mapsLauncher.openPlace(place)) null else EventNotice.NoMapsApp
    }

    private fun run(
        action: EventAction,
        send: suspend () -> Unit,
    ) {
        if (pending.value != null) return
        pending.value = action
        notice.value = null
        viewModelScope.launch {
            try {
                send()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                notice.value = noticeOf(error)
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
    val pending: EventAction? = null,
    val notice: EventNotice? = null,
)

/** The notice for an action the server refused, as the web's eventErrorText reads its problem. */
private fun noticeOf(error: Exception): EventNotice {
    val problem = (error as? ApiProblemException)?.problem ?: return EventNotice.ActionFailed
    return when {
        problem.type == ALREADY_SHARED_PROBLEM -> EventNotice.AlreadyShared
        problem.status == HttpStatusCode.Forbidden.value -> EventNotice.Forbidden
        problem.status == HttpStatusCode.NotFound.value -> EventNotice.NotFound
        else -> EventNotice.ActionFailed
    }
}

/** packages/contracts/src/problem.ts: sharing an event that is shared already. */
private const val ALREADY_SHARED_PROBLEM = "/problems/event-already-shared"
