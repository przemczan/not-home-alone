package com.nothomealone.calendar.data

import kotlin.time.Instant

/*
 * Outside calendars: another service's calendar, such as a school's, shown by its iCal link
 * (docs/calendar/spec.md#outside-calendars). The link is a secret: it is only ever a parameter of the change that
 * sends it, never part of a record here, so nothing kept or logged can hold it.
 */

/** An outside calendar as the member sees it. */
data class OutsideCalendar(
    val id: String,
    val name: String,
    /** One of the member colours' names, such as `teal`. */
    val colour: String,
    /** Whether only its owner sees it. */
    val private: Boolean,
    /** Whether the member hides it, for themselves alone. */
    val hidden: Boolean,
    val owner: OutsideCalendarOwner,
    /** When a refresh last succeeded; null until the first one. */
    val lastUpdatedAt: Instant?,
    /** Why the last refresh failed; the events of the last good one stay. */
    val error: OutsideCalendarError?,
    /** How many of its events couldn't be read, so they don't show. */
    val skippedEvents: Int,
    /** Whether a refresh is running or waiting for its turn. */
    val refreshing: Boolean,
)

/** The member who added an outside calendar; one removed from the family since keeps their name. */
data class OutsideCalendarOwner(
    val memberId: String?,
    val displayName: String,
    val removed: Boolean,
)

/** Why an outside calendar's last refresh failed (packages/contracts/src/calendar/outside-calendars.ts). */
enum class OutsideCalendarError(
    val code: String,
) {
    AddressNotAllowed("address-not-allowed"),
    Unreachable("unreachable"),
    TimedOut("timed-out"),
    TooManyRedirects("too-many-redirects"),
    AccessDenied("access-denied"),
    NotFound("not-found"),
    UnexpectedAnswer("unexpected-answer"),
    FileTooLarge("file-too-large"),
    NotACalendar("not-a-calendar"),
    TooManyEvents("too-many-events"),
    TooManyOccurrences("too-many-occurrences"),
    ReadingTimedOut("reading-timed-out"),
    ReadingFailed("reading-failed"),
    LinkUnreadable("link-unreadable"),

    /** A code newer than this app. */
    Unknown(""),
    ;

    companion object {
        fun of(code: String): OutsideCalendarError = entries.firstOrNull { it.code == code } ?: Unknown
    }
}

/** What the server refused of a change to an outside calendar, where the screen has words of its own for it. */
sealed interface OutsideCalendarRefusal {
    /** The link isn't one the server fetches: another scheme, or a user name or password in it. */
    data object LinkNotAllowed : OutsideCalendarRefusal

    /** The family has [OUTSIDE_CALENDARS_MAX] already, others' private ones included. */
    data object TooManyCalendars : OutsideCalendarRefusal

    /** Not the member's to do, such as after their access or the calendar's owner changed. */
    data object Forbidden : OutsideCalendarRefusal

    /** Refreshed too often: it may be again at [retryAt], null when the server didn't say. */
    data class RateLimited(
        val retryAt: Instant?,
    ) : OutsideCalendarRefusal
}

/** The server refused a change to an outside calendar with [refusal]; its message never holds the link. */
class OutsideCalendarException(
    val refusal: OutsideCalendarRefusal,
    cause: Throwable? = null,
) : Exception("The change to the outside calendar was refused", cause)

/** The most outside calendars a family has, private ones included (packages/contracts). */
const val OUTSIDE_CALENDARS_MAX = 20

/** The longest name of an outside calendar, once trimmed (packages/contracts). */
const val OUTSIDE_CALENDAR_NAME_MAX_LENGTH = 60

/** The longest link the server takes, once trimmed (packages/contracts). */
const val OUTSIDE_CALENDAR_LINK_MAX_LENGTH = 2000
