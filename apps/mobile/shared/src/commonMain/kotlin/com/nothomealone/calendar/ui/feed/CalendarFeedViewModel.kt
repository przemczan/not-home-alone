package com.nothomealone.calendar.ui.feed

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.calendar.data.CalendarFeedLink
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.MadeCalendarFeedLink
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.BrowserLauncher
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
 * The member's phone calendar link, as the web's feed-settings-page.tsx: whether one is active, never its
 * address. "Make link" makes the first; "Make a new link" and "Turn off feed" ask first, as the new link ends the
 * old one. A link just made is the one time its address is given (calendar decision 0013): it is kept here only,
 * in memory, for its sheet, and gone once Done closes it; never in the cache, saved state or a route.
 */
class CalendarFeedViewModel(
    private val repository: CalendarRepository,
    private val browserLauncher: BrowserLauncher,
) : ViewModel() {
    private val local = MutableStateFlow(FeedLocal())
    private val noticeChannel = Channel<CalendarFeedNotice>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<CalendarFeedNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<CalendarFeedUiState> =
        combine(repository.feedLink, local) { link, local ->
            CalendarFeedUiState(
                link = link,
                draftOnlyTakingPart = local.draftOnlyTakingPart,
                busy = local.busy,
                confirming = local.confirming,
                made = local.made,
                noCalendarApp = local.noCalendarApp,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), CalendarFeedUiState())

    private val currentLink: CalendarFeedLink?
        get() = (uiState.value.link as? LoadState.Content)?.data

    /** Pull to refresh and "Try again". */
    suspend fun refresh() = repository.refreshFeedLink()

    /** "Only events I take part in": saved at once on an active link, else kept for the link to be made. */
    fun onOnlyTakingPartChange(onlyTakingPart: Boolean) {
        if (currentLink == null) {
            local.update { it.copy(draftOnlyTakingPart = onlyTakingPart) }
            return
        }
        write(FeedBusy.Setting) { repository.setFeedLink(onlyTakingPart) }
    }

    /** "Make link", with no link yet. */
    fun onMake() {
        if (currentLink != null) return
        make(local.value.draftOnlyTakingPart)
    }

    /** "Make a new link": asks first, as the old link stops working. */
    fun onRenew() {
        local.update { if (it.busy != null) it else it.copy(confirming = FeedConfirm.Renew) }
    }

    /** "Turn off feed": asks first. */
    fun onTurnOff() {
        local.update { if (it.busy != null) it else it.copy(confirming = FeedConfirm.TurnOff) }
    }

    /** The dialog's Cancel, Back or a tap outside it. */
    fun onConfirmDismissed() {
        local.update { it.copy(confirming = null) }
    }

    /** The dialog's confirm: makes the new link, or turns the feed off. */
    fun onConfirmed() {
        val confirming = local.value.confirming ?: return
        local.update { it.copy(confirming = null) }
        when (confirming) {
            FeedConfirm.Renew -> {
                make(currentLink?.onlyTakingPart ?: local.value.draftOnlyTakingPart)
            }

            FeedConfirm.TurnOff -> {
                write(FeedBusy.TurningOff) {
                    repository.turnOffFeed()
                    noticeChannel.send(CalendarFeedNotice.TurnedOff)
                }
            }
        }
    }

    /** "Add to calendar": the link as `webcal://`, which the phone's calendar app adds when one takes it. */
    fun onAddToCalendar() {
        val made = local.value.made ?: return
        if (!browserLauncher.openExternally(made.webcalUrl)) local.update { it.copy(noCalendarApp = true) }
    }

    /** Done, the only way the made link's sheet closes: the address is gone for good. */
    fun onMadeLinkDone() {
        local.update { it.copy(made = null, noCalendarApp = false) }
    }

    private fun make(onlyTakingPart: Boolean) {
        write(FeedBusy.Making) {
            val made = repository.makeFeedLink(onlyTakingPart)
            local.update { it.copy(made = made, noCalendarApp = false) }
        }
    }

    private fun write(
        busy: FeedBusy,
        block: suspend () -> Unit,
    ) {
        if (local.value.busy != null) return
        local.update { it.copy(busy = busy) }
        viewModelScope.launch {
            try {
                block()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                noticeChannel.send(CalendarFeedNotice.WriteFailed(exception))
            } finally {
                local.update { it.copy(busy = null) }
            }
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

private data class FeedLocal(
    val draftOnlyTakingPart: Boolean = false,
    val busy: FeedBusy? = null,
    val confirming: FeedConfirm? = null,
    val made: MadeCalendarFeedLink? = null,
    val noCalendarApp: Boolean = false,
)

/** What is being written, which disables the controls and shows on its button. */
enum class FeedBusy { Making, Setting, TurningOff }

/** The question asked before a write. */
enum class FeedConfirm { Renew, TurnOff }

data class CalendarFeedUiState(
    /** The member's link without its address; null with none. */
    val link: LoadState<CalendarFeedLink?> = LoadState.Loading,
    /** "Only events I take part in" for the link to be made, with none yet. */
    val draftOnlyTakingPart: Boolean = false,
    val busy: FeedBusy? = null,
    val confirming: FeedConfirm? = null,
    /** The link just made, for its sheet alone; null once Done closed it. */
    val made: MadeCalendarFeedLink? = null,
    /** "Add to calendar" found no app on the phone to take the link. */
    val noCalendarApp: Boolean = false,
)

/** A snackbar on the phone calendar screen. */
sealed interface CalendarFeedNotice {
    data object TurnedOff : CalendarFeedNotice

    /** A write failed: the server refused, or couldn't be reached. */
    data class WriteFailed(
        val cause: Exception,
    ) : CalendarFeedNotice
}
