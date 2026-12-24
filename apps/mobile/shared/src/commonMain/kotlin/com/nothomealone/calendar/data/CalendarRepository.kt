package com.nothomealone.calendar.data

import com.nothomealone.comments.Comment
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
     * member takes part in, and every profile birthday still. The events of the outside calendars the member doesn't
     * hide are among them, but not with [takingPart], as they are nobody's.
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

    /**
     * The birthdays on the days [from] to [to], at most [OCCURRENCE_RANGE_MAX_DAYS] days, by date then name:
     * every profile birthday and each Birthday event's occurrences the member sees.
     */
    fun upcomingBirthdays(
        from: LocalDate,
        to: LocalDate,
    ): Flow<LoadState<List<UpcomingBirthday>>>

    suspend fun refreshUpcomingBirthdays(
        from: LocalDate,
        to: LocalDate,
    )

    /** The member's default calendar reminders. */
    val reminderSettings: Flow<LoadState<CalendarReminderSettings>>

    suspend fun refreshReminderSettings()

    suspend fun setReminderSettings(settings: CalendarReminderSettings): CalendarReminderSettings

    /** The member's own reminders on an event, at [occurrence] when it repeats. */
    fun myReminders(
        eventId: String,
        occurrence: String?,
    ): Flow<LoadState<MyEventReminders>>

    /**
     * Sets the member's own reminders on the event, for every repeat of it: up to [OWN_REMINDERS_MAX], each
     * different; none turns them off. [occurrence] is the one shown, whose kind the answer is for.
     */
    suspend fun setMyReminders(
        eventId: String,
        occurrence: String?,
        choices: List<ReminderChoice>,
    ): MyEventReminders

    /** Goes back to the member's default on the event. */
    suspend fun resetMyReminders(
        eventId: String,
        occurrence: String?,
    ): MyEventReminders

    /**
     * Finds events, past and future, by the words of their title, description and place: the ones not over yet first.
     * It answers the first page; members' profile birthdays aren't among them. [query] is cut to what the server takes.
     */
    suspend fun findEvents(query: String): FoundEvents

    /** An event's comments, at [occurrence] when it repeats, oldest first. */
    fun comments(
        eventId: String,
        occurrence: String?,
    ): Flow<LoadState<List<Comment>>>

    suspend fun refreshComments(
        eventId: String,
        occurrence: String?,
    )

    /** Adds a comment, its mentions as `<@memberId>`; an unknown mention throws its problem. */
    suspend fun addComment(
        eventId: String,
        occurrence: String?,
        body: String,
    )

    /** Deletes a comment; [occurrence] is the one its list was loaded for. */
    suspend fun deleteComment(
        eventId: String,
        occurrence: String?,
        commentId: String,
    )

    /** The member's phone calendar link, without its secret; null with none. */
    val feedLink: Flow<LoadState<CalendarFeedLink?>>

    suspend fun refreshFeedLink()

    /** Makes a new link, ending the member's old one; the answer is the only time its address is given. */
    suspend fun makeFeedLink(onlyTakingPart: Boolean): MadeCalendarFeedLink

    /** Narrows the member's link to their own events, or widens it again. */
    suspend fun setFeedLink(onlyTakingPart: Boolean): CalendarFeedLink

    /** Ends the member's link. */
    suspend fun turnOffFeed()

    /** The outside calendars the member sees, hidden ones too, by name. */
    val outsideCalendars: Flow<LoadState<List<OutsideCalendar>>>

    suspend fun refreshOutsideCalendars()

    /*
     * The changes to outside calendars. One the screens have words for throws [OutsideCalendarException]. A `link` is
     * a secret: it is sent and kept nowhere.
     */

    /** Adds an outside calendar, whose first refresh starts at once; the list tells how it went. */
    suspend fun addOutsideCalendar(
        link: String,
        name: String,
        colour: String,
        private: Boolean,
    ): OutsideCalendar

    suspend fun changeOutsideCalendar(
        calendarId: String,
        name: String,
        colour: String,
    ): OutsideCalendar

    /** Gives the calendar a new link; its events stay until the new link's first good refresh. */
    suspend fun replaceOutsideCalendarLink(
        calendarId: String,
        link: String,
    ): OutsideCalendar

    /** Shares the member's private outside calendar with the family, for good. */
    suspend fun shareOutsideCalendar(calendarId: String): OutsideCalendar

    /** Starts a refresh now; the list tells how it went. */
    suspend fun refreshOutsideCalendar(calendarId: String): OutsideCalendar

    /** Hides the calendar and its events from the member alone, or shows them again. */
    suspend fun hideOutsideCalendar(
        calendarId: String,
        hidden: Boolean,
    ): OutsideCalendar

    /** Removes the calendar and its events for everyone. */
    suspend fun removeOutsideCalendar(calendarId: String)
}

/** The days one list of occurrences covers, cut in [timeZone]. */
data class OccurrenceRange(
    val from: LocalDate,
    val to: LocalDate,
    val timeZone: String,
    val takingPart: Boolean,
)

/** The events a search found: its first page, and how many there are in all. */
data class FoundEvents(
    val events: List<CalendarItem.Occurrence>,
    val total: Int,
)

/** The longest text the server searches for (packages/contracts/src/search.ts). */
const val SEARCH_QUERY_MAX_LENGTH = 100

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

    /** Every range's upcoming birthdays; [birthdays] names one. */
    const val BIRTHDAYS = "$ROOT/birthdays"

    /** Every event's own key; [event] names one. */
    const val EVENT = "$ROOT/event"
    const val PARTICIPANTS = "$ROOT/participants"

    /** Every event's own reminders; [myReminders] names one. An event's change can change its kind. */
    const val MY_REMINDERS = "$ROOT/my-reminders"
    const val REMINDER_SETTINGS = "$ROOT/reminder-settings"

    /** Every event's comments; [comments] names one. */
    const val COMMENTS = "$ROOT/comments"
    const val FEED_LINK = "$ROOT/feed-link"
    const val OUTSIDE_CALENDARS = "$ROOT/outside-calendars"

    fun occurrences(range: OccurrenceRange): String =
        "$OCCURRENCES/${range.from}/${range.to}/${range.timeZone}/${if (range.takingPart) "taking-part" else "all"}"

    fun event(
        eventId: String,
        occurrence: String?,
    ): String = "$EVENT/$eventId/${occurrenceKey(occurrence)}"

    fun birthdays(
        from: LocalDate,
        to: LocalDate,
    ): String = "$BIRTHDAYS/$from/$to"

    /** Every occurrence's of one event, as they share the event's own reminders. */
    fun myReminders(eventId: String): String = "$MY_REMINDERS/$eventId"

    fun myReminders(
        eventId: String,
        occurrence: String?,
    ): String = "${myReminders(eventId)}/${occurrenceKey(occurrence)}"

    fun comments(
        eventId: String,
        occurrence: String?,
    ): String = "$COMMENTS/$eventId/${occurrenceKey(occurrence)}"

    private fun occurrenceKey(occurrence: String?): String = occurrence ?: "-"
}
