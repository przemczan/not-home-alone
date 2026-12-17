package com.nothomealone.calendar.data

import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.ModuleKeys
import kotlinx.coroutines.flow.Flow
import kotlinx.datetime.LocalDate

/**
 * The calendar (docs/calendar/spec.md) through the QueryCache, in memory only (docs/mobile-app/decisions/0006).
 * Repeats are expanded by the server (calendar decision 0007), so a range's occurrences come ready to draw. A
 * live event invalidates what it makes out of date ([com.nothomealone.calendar.CalendarModuleEntry]); a change
 * made here invalidates the occurrences and keeps the server's answer as the event's own.
 */
interface CalendarRepository {
    /**
     * The occurrences and profile birthdays overlapping the days [from] to [to], at most
     * [OCCURRENCE_RANGE_MAX_DAYS] days, the days cut in [timeZone]; with [takingPart], only the events the
     * member takes part in, and every profile birthday still.
     */
    fun occurrences(range: OccurrenceRange): Flow<LoadState<List<CalendarItem>>>

    /** One event, at [occurrence] when it repeats (its first when null). */
    fun event(
        eventId: String,
        occurrence: String?,
    ): Flow<LoadState<CalendarEvent>>

    /** The members who may take part, by display name. */
    val participants: Flow<LoadState<List<CalendarParticipant>>>

    suspend fun refreshOccurrences(range: OccurrenceRange)

    suspend fun refreshEvent(
        eventId: String,
        occurrence: String?,
    )

    /** Makes an event; a refused form throws [EventFormException]. */
    suspend fun createEvent(event: NewCalendarEvent): CalendarEvent

    /**
     * Changes an event: [scope] and [occurrence] say which occurrences of a repeating one, and are left out for
     * one that doesn't repeat. A refused form throws [EventFormException].
     */
    suspend fun changeEvent(
        eventId: String,
        changes: CalendarEventChanges,
        scope: EventScope?,
        occurrence: String?,
    ): CalendarEvent

    suspend fun deleteEvent(
        eventId: String,
        scope: EventScope?,
        occurrence: String?,
    )

    /** Shares the owner's private event with the family. */
    suspend fun shareEvent(eventId: String): CalendarEvent
}

/** The days one list of occurrences covers, cut in [timeZone]. */
data class OccurrenceRange(
    val from: LocalDate,
    val to: LocalDate,
    val timeZone: String,
    val takingPart: Boolean,
)

/** The longest range one list of occurrences covers, in days (packages/contracts calendar routes). */
const val OCCURRENCE_RANGE_MAX_DAYS = 400

/** The server refused the form with [error], which the form shows on its field. */
class EventFormException(
    val error: EventFormError,
    cause: Throwable? = null,
) : Exception(error.code, cause)

/** The calendar's QueryCache keys; every one is under the module's key, so switching it off loads them all again. */
object CalendarQueries {
    const val ROOT = ModuleKeys.CALENDAR

    /** Every range's occurrences; [occurrences] names one. */
    const val OCCURRENCES = "$ROOT/occurrences"

    /** Profile birthdays and Birthday events' lists, which the next Task adds; invalidated already by the events. */
    const val BIRTHDAYS = "$ROOT/birthdays"

    /** Every event's own key; [event] names one. */
    const val EVENT = "$ROOT/event"
    const val PARTICIPANTS = "$ROOT/participants"

    fun occurrences(range: OccurrenceRange): String =
        "$OCCURRENCES/${range.from}/${range.to}/${range.timeZone}/${if (range.takingPart) "taking-part" else "all"}"

    fun event(
        eventId: String,
        occurrence: String?,
    ): String = "$EVENT/$eventId/${occurrence ?: "-"}"
}
