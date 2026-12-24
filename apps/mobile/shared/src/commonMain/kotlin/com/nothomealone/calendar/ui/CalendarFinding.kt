package com.nothomealone.calendar.ui

import com.nothomealone.calendar.data.CalendarReminderSettings
import com.nothomealone.calendar.data.UpcomingBirthday
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.text.isFoundBy
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime

/** What the calendar tells the member once, as a snackbar. */
sealed interface CalendarNotice {
    /** The event typed in the dock's field was made. */
    data class Added(
        val title: String,
        val day: LocalDate,
    ) : CalendarNotice

    /** It wasn't, so [title] goes back into the field. */
    data class NotAdded(
        val title: String,
    ) : CalendarNotice
}

/** What the options show at the end of the rows that open a screen; null until known. */
data class CalendarOptions(
    val nextBirthday: UpcomingBirthday? = null,
    val reminders: CalendarReminderSettings? = null,
    /** Whether a phone calendar gets the member's events. */
    val phoneCalendar: Boolean? = null,
    /** How many outside calendars the member sees, hidden ones too. */
    val outsideCalendars: Int? = null,
)

/** Where the server's part of a search is. */
enum class SearchState { Searching, Done, Failed }

/** What the dock's field finds for [text]. */
data class EventsFound(
    val text: String = "",
    val events: List<ViewEvent> = emptyList(),
    val server: SearchState = SearchState.Done,
)

/**
 * The events [onPhone] whose title or place has [text], then those [onServer], which matched there already: one of
 * each repeating event, the first that isn't over at [now], or else the last there was. The phone holds only some days,
 * so where the server knows a nearer one, that one takes its place.
 */
internal fun foundEvents(
    text: String,
    onPhone: List<ViewEvent>,
    onServer: List<ViewEvent>,
    now: LocalDateTime,
): List<ViewEvent> {
    if (text.isEmpty()) return emptyList()
    // The server's search leaves outside events out, so the phone's does too.
    val matching = onPhone.filter { it.outside == null }.filter { it.title.isFoundBy(text) || it.place.isFoundBy(text) }
    val held = matching.nearestFirst(now).distinctBy { it.target.wholeEvent }
    val found = onServer.distinctBy { it.target.wholeEvent }
    val nearest =
        held.map { event ->
            (listOf(event) + found.filter { it.target.wholeEvent == event.target.wholeEvent }).nearestFirst(now).first()
        }
    return (nearest + found).distinctBy { it.target.wholeEvent }
}

/** Those not over at [now], the soonest first, then those over, the latest first. */
private fun List<ViewEvent>.nearestFirst(now: LocalDateTime): List<ViewEvent> {
    val (over, ahead) = partition { it.end <= now }
    return ahead.sortedBy { it.start } + over.sortedByDescending { it.start }
}

/** The same for every occurrence of one event. */
private val ViewTarget.wholeEvent: String
    get() =
        when (this) {
            is ViewTarget.Event -> eventId
            is ViewTarget.Profile, is ViewTarget.OutsideEvent -> key
        }
