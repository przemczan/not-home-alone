package com.nothomealone.calendar.ui.outside

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.OutsideCalendar
import com.nothomealone.calendar.data.OutsideCalendarException
import com.nothomealone.calendar.data.OutsideCalendarRefusal
import com.nothomealone.data.api.isNotFound
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.di.AppScope
import com.nothomealone.states.OfflineState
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
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.plus
import kotlin.time.Instant

/**
 * The outside calendars the member sees, with one of them, its options, a question or a form open over the list: at
 * first the one with [openedCalendarId], if any. The list tells how a refresh went; a change shows as soon as the list
 * has loaded again, but hiding one shows at once. A calendar's link is only ever in the open [OutsideCalendarForm].
 */
class OutsideCalendarsViewModel(
    openedCalendarId: String?,
    private val repository: CalendarRepository,
    permissions: Flow<CalendarPermissions>,
    offlineState: OfflineState,
    appScope: AppScope,
) : ViewModel() {
    // On the app's job, so leaving the screen doesn't cancel a change on its way, but on the screen's thread.
    private val writes: CoroutineScope = appScope + viewModelScope.coroutineContext.minusKey(Job)
    private val local = MutableStateFlow(OutsideLocal(open = openedCalendarId?.let(OutsideCalendarsPanel::Calendar)))
    private val noticeChannel = Channel<OutsideCalendarsNotice>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<OutsideCalendarsNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<OutsideCalendarsUiState> =
        combine(repository.outsideCalendars, local, permissions, offlineState.offline.map { it != null }) { loaded, now, viewer, offline ->
            OutsideCalendarsUiState(
                calendars = loaded.mapContent { calendars -> calendars.map(now::shown) },
                open = now.open,
                sending = now.sending,
                permissions = viewer,
                offline = offline,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), OutsideCalendarsUiState())

    init {
        viewModelScope.launch { combine(repository.outsideCalendars, local, ::Pair).collect { (loaded, now) -> follow(loaded, now) } }
    }

    /** Pull to refresh and "Try again": the list, not the calendars' websites. */
    suspend fun refresh() = repository.refreshOutsideCalendars()

    /** Opens [panel] over the list, or in the place of the one open. */
    fun onOpen(panel: OutsideCalendarsPanel) {
        forgetLink()
        local.update { it.copy(open = panel) }
    }

    fun onOpenForm(kind: OutsideCalendarFormKind) {
        val calendars = (uiState.value.calendars as? LoadState.Content)?.data.orEmpty()
        onOpen(OutsideCalendarsPanel.Form(OutsideCalendarForm(kind, unusedColour(calendars))))
    }

    /** Closes the topmost panel, back to the one it was opened from; a form's link goes with it. */
    fun onClose() {
        forgetLink()
        local.update { it.copy(open = it.open?.under) }
    }

    /** The open form's wide button. What is wrong shows in the form, which then keeps the link to correct. */
    fun onSend() {
        val form = (local.value.open as? OutsideCalendarsPanel.Form)?.form ?: return
        form.problem = form.check()
        if (form.problem != null) return
        val name =
            form.name.text
                .toString()
                .trim()
        val link =
            form.link.text
                .toString()
                .trim()
        send(form) {
            val notice =
                when (val kind = form.kind) {
                    OutsideCalendarFormKind.Add -> {
                        OutsideCalendarsNotice.Added(repository.addOutsideCalendar(link, name, form.colour, form.private).name)
                    }

                    is OutsideCalendarFormKind.Edit -> {
                        OutsideCalendarsNotice.Saved(repository.changeOutsideCalendar(kind.calendar.id, name, form.colour).name)
                    }

                    is OutsideCalendarFormKind.ReplaceLink -> {
                        OutsideCalendarsNotice.NewLink(repository.replaceOutsideCalendarLink(kind.calendar.id, link).name)
                    }
                }
            form.forgetLink()
            notice
        }
    }

    /** The question's button before a calendar is removed for everyone. */
    fun onRemove(calendar: OutsideCalendar) =
        send {
            repository.removeOutsideCalendar(calendar.id)
            OutsideCalendarsNotice.Removed(calendar.name)
        }

    /** The question's button before the member's own calendar is shared for good. */
    fun onShare(calendar: OutsideCalendar) = send { OutsideCalendarsNotice.Shared(repository.shareOutsideCalendar(calendar.id).name) }

    /** "Show in my calendar", which shows at once; it goes back when it couldn't be saved. */
    fun onShownChange(
        calendar: OutsideCalendar,
        shown: Boolean,
    ) {
        if (calendar.id in local.value.hiding) return
        local.update { it.copy(hiding = it.hiding + (calendar.id to !shown)) }
        writes.launch {
            try {
                repository.hideOutsideCalendar(calendar.id, hidden = !shown)
                repository.refreshOutsideCalendars()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                noticeChannel.send(noticeOf(error, calendar.id))
            } finally {
                local.update { it.copy(hiding = it.hiding - calendar.id) }
            }
        }
    }

    /** "Refresh now": fetches the calendar again. Only the member who asked is told when that failed. */
    fun onRefreshCalendar(calendar: OutsideCalendar) {
        if (calendar.refreshing || calendar.id in local.value.asking) return
        local.update { it.copy(asking = it.asking + calendar.id) }
        writes.launch {
            try {
                repository.refreshOutsideCalendar(calendar.id)
                // The list as it was before says nothing of this refresh.
                repository.refreshOutsideCalendars()
                local.update { it.copy(awaited = it.awaited + calendar.id) }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                noticeChannel.send(noticeOf(error, calendar.id))
            } finally {
                local.update { it.copy(asking = it.asking - calendar.id) }
            }
        }
    }

    override fun onCleared() = forgetLink()

    private fun forgetLink() {
        (local.value.open as? OutsideCalendarsPanel.Form)?.form?.forgetLink()
    }

    /** What to say of [error]; one that says the calendar is gone closes what is open over it, too. */
    private fun noticeOf(
        error: Exception,
        calendarId: String?,
    ): OutsideCalendarsNotice =
        noticeOf(error).also { if (it == OutsideCalendarsNotice.Gone && calendarId != null) closePanelOf(calendarId) }

    private fun closePanelOf(calendarId: String) {
        if (local.value.open?.calendarId != calendarId) return
        forgetLink()
        local.update { if (it.open?.calendarId == calendarId) it.copy(open = null) else it }
    }

    /** Closes what is open over a calendar that is gone, and tells of a refresh the member asked for that failed. */
    private fun follow(
        loaded: LoadState<List<OutsideCalendar>>,
        now: OutsideLocal,
    ) {
        val calendars = (loaded as? LoadState.Content)?.data?.associateBy { it.id } ?: return
        val openId = now.open?.calendarId
        if (openId != null && openId !in calendars && !now.sending) {
            closePanelOf(openId)
            noticeChannel.trySend(OutsideCalendarsNotice.Gone)
        }
        now.awaited.filter { calendars[it]?.refreshing != true }.forEach { id ->
            local.update { it.copy(awaited = it.awaited - id) }
            calendars[id]?.takeIf { it.error != null }?.let { noticeChannel.trySend(OutsideCalendarsNotice.DidNotUpdate(it.name)) }
        }
    }

    /** Sends one change at a time. Once it is done the list shows, with what [change] says; a [form] keeps what the server refused. */
    private fun send(
        form: OutsideCalendarForm? = null,
        change: suspend () -> OutsideCalendarsNotice,
    ) {
        if (local.value.sending) return
        val from = local.value.open
        local.update { it.copy(sending = true) }
        writes.launch {
            val notice =
                try {
                    change().also { local.update { if (it.open == from) it.copy(open = null) else it } }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: Exception) {
                    val problem = problemOf(error)
                    if (problem != null && form != null && local.value.open == from) {
                        form.problem = problem
                        null
                    } else {
                        noticeOf(error, from?.calendarId)
                    }
                } finally {
                    local.update { it.copy(sending = false) }
                }
            if (notice != null) noticeChannel.send(notice)
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** What the server refused of a form, where the form says it; null for any other failure. */
private fun problemOf(error: Exception): OutsideCalendarFormProblem? =
    when ((error as? OutsideCalendarException)?.refusal) {
        OutsideCalendarRefusal.LinkNotAllowed -> OutsideCalendarFormProblem.LinkNotAllowed
        OutsideCalendarRefusal.TooManyCalendars -> OutsideCalendarFormProblem.TooManyCalendars
        OutsideCalendarRefusal.Forbidden, is OutsideCalendarRefusal.RateLimited, null -> null
    }

private fun noticeOf(error: Exception): OutsideCalendarsNotice {
    val refusal = (error as? OutsideCalendarException)?.refusal
    return when {
        refusal is OutsideCalendarRefusal.RateLimited -> OutsideCalendarsNotice.TooOften(refusal.retryAt)
        refusal == OutsideCalendarRefusal.Forbidden -> OutsideCalendarsNotice.Forbidden
        refusal == OutsideCalendarRefusal.LinkNotAllowed -> OutsideCalendarsNotice.LinkNotAllowed
        refusal == OutsideCalendarRefusal.TooManyCalendars -> OutsideCalendarsNotice.TooManyCalendars
        error.isNotFound() -> OutsideCalendarsNotice.Gone
        else -> OutsideCalendarsNotice.WriteFailed(error)
    }
}

private data class OutsideLocal(
    val open: OutsideCalendarsPanel? = null,
    /** A form or a question's change is on its way. */
    val sending: Boolean = false,
    /** What the member just chose of a calendar's being hidden, by its id, until the list has it. */
    val hiding: Map<String, Boolean> = emptyMap(),
    /** The calendars whose refresh is being asked for. */
    val asking: Set<String> = emptySet(),
    /** Those whose refresh runs, until the list says how it went. */
    val awaited: Set<String> = emptySet(),
) {
    /** [calendar] with what the member just did to it. */
    fun shown(calendar: OutsideCalendar): OutsideCalendar =
        calendar.copy(
            hidden = hiding[calendar.id] ?: calendar.hidden,
            refreshing = calendar.refreshing || calendar.id in asking,
        )
}

/** What is open over the list of outside calendars. */
sealed interface OutsideCalendarsPanel {
    /** The calendar it is about; null for a new one. */
    val calendarId: String?

    /** What shows once it closes; null for the list. */
    val under: OutsideCalendarsPanel?

    data class Calendar(
        override val calendarId: String,
    ) : OutsideCalendarsPanel {
        override val under: OutsideCalendarsPanel? get() = null
    }

    data class Options(
        override val calendarId: String,
    ) : OutsideCalendarsPanel {
        override val under: OutsideCalendarsPanel get() = Calendar(calendarId)
    }

    /** Asks before removing it. */
    data class Remove(
        override val calendarId: String,
    ) : OutsideCalendarsPanel {
        override val under: OutsideCalendarsPanel get() = Options(calendarId)
    }

    /** Asks before sharing it. */
    data class Share(
        override val calendarId: String,
    ) : OutsideCalendarsPanel {
        override val under: OutsideCalendarsPanel get() = Options(calendarId)
    }

    data class Form(
        val form: OutsideCalendarForm,
    ) : OutsideCalendarsPanel {
        override val calendarId: String?
            get() =
                when (val kind = form.kind) {
                    OutsideCalendarFormKind.Add -> null
                    is OutsideCalendarFormKind.Edit -> kind.calendar.id
                    is OutsideCalendarFormKind.ReplaceLink -> kind.calendar.id
                }
        override val under: OutsideCalendarsPanel? get() = calendarId?.let(::Calendar)
    }
}

data class OutsideCalendarsUiState(
    val calendars: LoadState<List<OutsideCalendar>> = LoadState.Loading,
    val open: OutsideCalendarsPanel? = null,
    /** The open form or question is on its way, which its button shows. */
    val sending: Boolean = false,
    val permissions: CalendarPermissions = CalendarPermissions.None,
    /** The phone is offline. */
    val offline: Boolean = false,
)

/** A snackbar on the outside calendars' screen. */
sealed interface OutsideCalendarsNotice {
    data class Added(
        val name: String,
    ) : OutsideCalendarsNotice

    data class Saved(
        val name: String,
    ) : OutsideCalendarsNotice

    data class Removed(
        val name: String,
    ) : OutsideCalendarsNotice

    data class Shared(
        val name: String,
    ) : OutsideCalendarsNotice

    data class NewLink(
        val name: String,
    ) : OutsideCalendarsNotice

    /** A refresh the member asked for failed; the calendar's panel says why. */
    data class DidNotUpdate(
        val name: String,
    ) : OutsideCalendarsNotice

    /** Refreshed too often: it may be again at [retryAt], null when the server didn't say. */
    data class TooOften(
        val retryAt: Instant?,
    ) : OutsideCalendarsNotice

    /** Someone removed the calendar, or stopped sharing it with the member. */
    data object Gone : OutsideCalendarsNotice

    data object Forbidden : OutsideCalendarsNotice

    /** Refused after its form closed. */
    data object LinkNotAllowed : OutsideCalendarsNotice

    /** Refused after its form closed. */
    data object TooManyCalendars : OutsideCalendarsNotice

    /** A write failed: the server couldn't do it, or couldn't be reached. */
    data class WriteFailed(
        val cause: Exception,
    ) : OutsideCalendarsNotice
}
