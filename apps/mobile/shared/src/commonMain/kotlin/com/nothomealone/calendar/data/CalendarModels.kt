package com.nothomealone.calendar.data

import com.nothomealone.data.api.FieldChange
import com.nothomealone.links.ResolvedLink
import com.nothomealone.links.StoredLink
import com.nothomealone.madethrough.MadeThrough
import com.nothomealone.repeat.Repeat
import kotlinx.datetime.LocalDate
import kotlin.time.Instant

/*
 * The calendar's records as the app works with them (packages/contracts/src/calendar/routes.ts), mapped
 * from the generated API models in CalendarMapping.kt. Times an event is set in are its own wall clock:
 * `YYYY-MM-DD` for an all-day event and `YYYY-MM-DDTHH:mm` for a timed one; a timed
 * event is also its moments, [CalendarItem.Occurrence.startsAt] and [CalendarItem.Occurrence.endsAt],
 * which the views show on the wall clock of the shown time zone.
 */

/** An event's category, from the server's fixed list; [Event] when not chosen. */
enum class EventCategory(
    val apiValue: String,
) {
    Event("event"),
    Birthday("birthday"),
    Anniversary("anniversary"),
    Appointment("appointment"),
    Sport("sport"),
    Meeting("meeting"),
    Bill("bill"),
    Holiday("holiday"),
    Other("other"),
    ;

    companion object {
        fun of(apiValue: String): EventCategory = entries.firstOrNull { it.apiValue == apiValue } ?: Event
    }
}

/** One thing on a day of the calendar: an occurrence of an event, a member's profile birthday or an outside calendar's event. */
sealed interface CalendarItem {
    /** An occurrence of an event in the range; a non-repeating event has one, with no [occurrence] key. */
    data class Occurrence(
        val eventId: String,
        /** The occurrence's key, its original start on the event's wall clock; null when it doesn't repeat. */
        val occurrence: String?,
        val title: String,
        /** Where the event is, as text; empty for none or a [placeLink]. */
        val place: String,
        val category: EventCategory,
        val private: Boolean,
        val ownerId: String,
        /** Who takes part, in the order chosen; the first one's colour draws its block. */
        val participantIds: List<String>,
        val repeats: Boolean,
        val allDay: Boolean,
        /** On the event's wall clock ([EventLocalTime]). */
        val start: String,
        val end: String,
        /** The event's IANA zone; null for an all-day event. */
        val timeZone: String?,
        /** The moments of a timed event; null for an all-day one, which is dates everywhere. */
        val startsAt: Instant?,
        val endsAt: Instant?,
        /** On a Birthday event, the age turned that day when its year of birth is known. */
        val turns: Int?,
        /** Where the event is, as a link to another module's item, such as a family place; null for none. */
        val placeLink: ResolvedLink? = null,
    ) : CalendarItem

    /** A member's profile birthday, changed only in their profile; it opens their profile. */
    data class ProfileBirthday(
        val id: String,
        val memberId: String,
        val displayName: String,
        val date: LocalDate,
        /** The age turned that day, when the year of birth is known. */
        val turns: Int?,
    ) : CalendarItem

    /** An event of an [OutsideCalendar]: read-only, and nobody's in the family. */
    data class OutsideEvent(
        /** New each time its calendar changes, so it names the event only within one answer. */
        val id: String,
        val calendarId: String,
        /** Empty when the calendar gives none. */
        val title: String,
        val place: String,
        val description: String,
        val allDay: Boolean,
        /** On the event's wall clock ([EventLocalTime]). */
        val start: String,
        val end: String,
        /** The moments of a timed event; null for an all-day one, which is dates everywhere. */
        val startsAt: Instant?,
        val endsAt: Instant?,
    ) : CalendarItem
}

/** A member taking part in an event; one removed from the family since keeps their name. */
data class EventParticipant(
    val memberId: String,
    val displayName: String,
    val removed: Boolean,
)

/** A member who may take part in an event, as the form offers them. */
data class CalendarParticipant(
    val memberId: String,
    val displayName: String,
)

/** An event, at one of its occurrences when it repeats. */
data class CalendarEvent(
    val id: String,
    /** The occurrence shown, by its key; null for an event that doesn't repeat. */
    val occurrence: String?,
    val title: String,
    val description: String,
    /** Where the event is, as text; empty for none or a [placeLink]. */
    val place: String,
    val category: EventCategory,
    val private: Boolean,
    val ownerId: String,
    val participants: List<EventParticipant>,
    val allDay: Boolean,
    val start: String,
    val end: String,
    val timeZone: String?,
    val startsAt: Instant?,
    val endsAt: Instant?,
    /** How the event's series repeats; null when it doesn't. */
    val repeat: Repeat?,
    /** Whether this occurrence was changed apart from its series. */
    val changed: Boolean,
    /** A Birthday event's year of birth. */
    val birthYear: Int?,
    /** Where the event is, as a link to another module's item, such as a family place, as the member sees it now. */
    val placeLink: ResolvedLink? = null,
    val madeThrough: MadeThrough = MadeThrough.Directly,
    val createdAt: Instant? = null,
    val updatedAt: Instant? = null,
)

/** Which occurrences of a repeating event a change or a delete takes. */
enum class EventScope(
    val apiValue: String,
) {
    /** This occurrence alone. */
    This("this"),

    /** This occurrence and the ones after it. */
    Following("following"),

    /** The whole series. */
    Series("series"),
}

/** What the form sends to make an event: every field, as the member left it. */
data class NewCalendarEvent(
    val title: String,
    val allDay: Boolean,
    val start: String,
    val end: String,
    val description: String,
    val place: String,
    val category: EventCategory,
    /** The zone a timed event is set in; null for an all-day one. */
    val timeZone: String?,
    val participantIds: List<String>,
    val private: Boolean,
    val repeat: Repeat?,
    val birthYear: Int?,
    /** The place picked as a link, never with a [place] text; null for none. */
    val placeLink: StoredLink? = null,
)

/**
 * What the form changes in an event; a field left null stays as it is. [repeat], [birthYear] and [placeLink] can
 * also be cleared, which the server reads as an explicit null, so each is a [FieldChange].
 */
data class CalendarEventChanges(
    val title: String? = null,
    val description: String? = null,
    val place: String? = null,
    val category: EventCategory? = null,
    val allDay: Boolean? = null,
    val start: String? = null,
    val end: String? = null,
    /** The zone a timed event is set in; left out for an all-day one, whose zone the server ignores. */
    val timeZone: String? = null,
    val participantIds: List<String>? = null,
    val repeat: FieldChange<Repeat>? = null,
    val birthYear: FieldChange<Int>? = null,
    val placeLink: FieldChange<StoredLink>? = null,
)

/** The form errors the server answers by code, each shown on its field. */
enum class EventFormError(
    val code: String,
) {
    EndsBeforeStart("event-ends-before-start"),
    RepeatNotOnStart("repeat-not-on-start"),
    BirthYearNotAllowed("birth-year-not-allowed"),
    ParticipantNotAllowed("participant-not-allowed"),

    /** The place picked can't be any more, as it was deleted meanwhile: a reason of `validation-failed`. */
    PlaceLinkNotAvailable("link-not-available"),
    ;

    companion object {
        fun of(code: String?): EventFormError? = entries.firstOrNull { it.code == code }
    }
}
