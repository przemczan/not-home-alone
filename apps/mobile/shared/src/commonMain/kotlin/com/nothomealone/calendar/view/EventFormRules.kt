package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.CalendarEventChanges
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.EventScope
import com.nothomealone.calendar.data.NewCalendarEvent
import com.nothomealone.data.api.FieldChange
import com.nothomealone.links.ResolvedLink
import com.nothomealone.links.StoredLink
import com.nothomealone.repeat.Repeat
import com.nothomealone.repeat.RepeatEnd
import com.nothomealone.repeat.withFirstDate
import com.nothomealone.time.familyTimeZoneOf
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import kotlinx.datetime.minus
import kotlin.time.Instant

/*
 * The event form's rules, as the web's event-form.tsx: a new event's defaults, an event as the form
 * holds it, the end following the start, the checks made before sending, and what is sent to make or change it.
 */

/** packages/contracts calendar routes: the longest title, place and description. */
const val EVENT_TITLE_MAX_LENGTH = 120
const val EVENT_PLACE_MAX_LENGTH = 200
const val EVENT_DESCRIPTION_MAX_LENGTH = 2000

/** docs/calendar/decisions/0010-birthdays-as-built.md: the earliest year of birth a Birthday takes. */
const val EARLIEST_BIRTH_YEAR = 1900

/** How long a new event lasts at first, in minutes. */
private const val NEW_EVENT_MINUTES = 60L

/** The times an event that is all day from the start shows, for when the member makes it timed. */
private val ALL_DAY_START_TIME = LocalTime(9, 0)
private val ALL_DAY_END_TIME = LocalTime(10, 0)

/** How an event's place is given: written as text, or picked as a link to another module's item, such as a family place. */
enum class PlaceKind { Text, Link }

/** An event as the form holds it. */
data class EventDraft(
    val title: String,
    val description: String,
    /** The place as written; kept while a place is picked, for when the member writes it again. */
    val place: String,
    val category: EventCategory,
    val allDay: Boolean,
    val startDate: LocalDate,
    /** Kept while all day, for when the member switches it off again. */
    val startTime: LocalTime,
    /** An all-day event's last day. */
    val endDate: LocalDate,
    val endTime: LocalTime,
    /** A timed event's IANA zone; the family's by default. */
    val timeZone: String,
    val participantIds: List<String>,
    val private: Boolean,
    /** How it repeats; null when it doesn't. */
    val repeat: Repeat?,
    /** A Birthday's year of birth; null for none. */
    val birthYear: Int?,
    val placeKind: PlaceKind = PlaceKind.Text,
    /** The place picked, as a link; null for none. */
    val placeLink: StoredLink? = null,
    /**
     * Whether the event's own place link stays as it is: until the member picks another or clears it, so one they
     * can't open now, whose item they don't know, is never sent.
     */
    val keepsEventLink: Boolean = false,
) {
    /** The start as it is compared: an all-day event's starts at its first day's midnight. */
    val start: LocalDateTime get() = startDate.atClock(if (allDay) LocalTime(0, 0) else startTime)

    /** The end as it is compared: an all-day event's is its last day's midnight, so it may end on its first. */
    val end: LocalDateTime get() = endDate.atClock(if (allDay) LocalTime(0, 0) else endTime)

    /** The years of birth a Birthday takes, 1900 to the year it starts; null for any other category, which has none. */
    val birthYearRange: IntRange? get() = (EARLIEST_BIRTH_YEAR..startDate.year).takeIf { category == EventCategory.Birthday }
}

private fun LocalDate.atClock(time: LocalTime): LocalDateTime = LocalDateTime(this, time)

/** Where a new event starts when it was picked before the form opened, on the family's wall clock. */
sealed interface NewEventStart {
    /** At a time: an empty hour of the Week or Day grid, or the picked day at the next whole hour. */
    data class At(
        val clock: LocalDateTime,
    ) : NewEventStart

    /** All of [day]. */
    data class AllDay(
        val day: LocalDate,
    ) : NewEventStart
}

/** A time picked on the grids of [shownZone], moved to the family's wall clock, where the form starts it. */
fun newEventStartAt(
    picked: LocalDateTime,
    shownZone: TimeZone,
    familyZone: TimeZone,
): NewEventStart.At = NewEventStart.At(wallClockIn(instantAt(picked, shownZone), familyZone))

/** The next whole hour in [zone] after [now]. */
fun nextWholeHour(
    now: Instant,
    zone: TimeZone,
): LocalDateTime {
    val clock = wallClockIn(now, zone)
    return wallClockPlus(clock.date.atClock(LocalTime(clock.hour, 0)), NEW_EVENT_MINUTES)
}

/**
 * A new event starts where it was picked, or at the next whole hour in the family's zone (the phone's while this
 * phone doesn't know it), for an hour, with nobody taking part, as the server's default. It is called [title], and in
 * a [category] given, a Birthday takes a birthday's presets.
 */
fun newEventDraft(
    now: Instant,
    familyZone: String,
    picked: NewEventStart? = null,
    category: EventCategory? = null,
    title: String = "",
): EventDraft {
    val start =
        when (picked) {
            null -> nextWholeHour(now, familyTimeZoneOf(familyZone))
            is NewEventStart.At -> picked.clock
            is NewEventStart.AllDay -> picked.day.atClock(ALL_DAY_START_TIME)
        }
    val end = wallClockPlus(start, NEW_EVENT_MINUTES)
    val draft =
        EventDraft(
            title = title,
            description = "",
            place = "",
            category = EventCategory.Event,
            allDay = picked is NewEventStart.AllDay,
            startDate = start.date,
            startTime = start.time,
            endDate = end.date,
            endTime = end.time,
            timeZone = familyZone,
            participantIds = emptyList(),
            private = false,
            repeat = null,
            birthYear = null,
        )
    return if (category == null) draft else draft.withCategory(category, isNew = true)
}

/** A Birthday takes its whole day and comes back every year, with no end, until the member changes that. */
private fun EventDraft.asBirthday(): EventDraft =
    copy(
        category = EventCategory.Birthday,
        allDay = true,
        endDate = startDate,
        repeat = Repeat.Yearly(interval = 1, ends = RepeatEnd.Never),
    )

/** The category chosen; a new event made a Birthday takes a birthday's day and repeat. */
fun EventDraft.withCategory(
    category: EventCategory,
    isNew: Boolean,
): EventDraft = if (category == EventCategory.Birthday && isNew) asBirthday() else copy(category = category)

/** The members taking part whom the form may send: removed members can't take part any more. */
private fun keptParticipants(event: CalendarEvent): List<String> = event.participants.filterNot { it.removed }.map { it.memberId }

/** [event] as the form holds it to edit it; an all-day one keeps times for when it is made timed. */
fun eventDraftOf(
    event: CalendarEvent,
    familyZone: String,
): EventDraft {
    val start = eventLocalTimeOf(event.start)
    val end = eventLocalTimeOf(event.end)
    return EventDraft(
        title = event.title,
        description = event.description,
        place = event.place,
        category = event.category,
        allDay = event.allDay,
        startDate = start.date,
        startTime = if (event.allDay) ALL_DAY_START_TIME else start.time,
        endDate = end.date,
        endTime = if (event.allDay) ALL_DAY_END_TIME else end.time,
        timeZone = event.timeZone ?: familyZone,
        participantIds = keptParticipants(event),
        private = event.private,
        repeat = event.repeat,
        birthYear = event.birthYear,
        placeKind = if (event.placeLink == null) PlaceKind.Text else PlaceKind.Link,
        placeLink = storedLinkOf(event.placeLink),
        keepsEventLink = event.placeLink != null,
    )
}

/** The stored link a resolved one names, while the member may open it; null otherwise. */
private fun storedLinkOf(link: ResolvedLink?): StoredLink? = (link as? ResolvedLink.Available)?.let { StoredLink(it.moduleKey, it.itemId) }

/** Whether the link [picked] is the one the event has, [current]. */
private fun sameLink(
    picked: StoredLink?,
    current: ResolvedLink?,
): Boolean = if (picked == null || current == null) picked == null && current == null else picked == storedLinkOf(current)

/** The place given as [kind]; what was written or picked the other way stays, for when the member switches back. */
fun EventDraft.withPlaceKind(kind: PlaceKind): EventDraft = copy(placeKind = kind)

/** Whether a place is given: written, picked, or the event's own link kept. */
val EventDraft.hasPlace: Boolean
    get() = if (placeKind == PlaceKind.Link) placeLink != null || keepsEventLink else place.isNotBlank()

/** The place written as [text], none when blank, in place of one picked. */
fun EventDraft.withPlaceText(text: String): EventDraft =
    copy(place = text, placeKind = PlaceKind.Text, placeLink = null, keepsEventLink = false)

/** The place [link] picked, or none, in place of the event's own. */
fun EventDraft.withPlaceLink(link: StoredLink?): EventDraft = copy(placeLink = link, keepsEventLink = false)

/**
 * Moves the start to [date] at [time], and the end with it, so the event keeps its length; a repeat stays on the
 * start's weekday or day.
 */
fun EventDraft.withStart(
    date: LocalDate = startDate,
    time: LocalTime = startTime,
): EventDraft {
    val before = startDate.atClock(startTime)
    val after = date.atClock(time)
    val end = wallClockPlus(endDate.atClock(endTime), wallMinutesBetween(before, after))
    return copy(
        startDate = date,
        startTime = time,
        endDate = end.date,
        endTime = end.time,
        repeat = repeat?.withFirstDate(before.date, after.date),
    )
}

/**
 * Makes the event last all day, or timed again. An end at midnight is the day before's, so 23:00 to 00:00 becomes one
 * day, not two; made timed, an end that would then be before the start is an hour after it.
 */
fun EventDraft.withAllDay(allDay: Boolean): EventDraft {
    if (allDay == this.allDay) return this
    val next = copy(allDay = allDay)
    if (allDay) {
        val endsAtMidnight = endTime == LocalTime(0, 0) && endDate > startDate
        return if (endsAtMidnight) next.copy(endDate = endDate.minus(1, DateTimeUnit.DAY)) else next
    }
    if (next.end >= next.start) return next
    val end = wallClockPlus(next.start, NEW_EVENT_MINUTES)
    return next.copy(endDate = end.date, endTime = end.time)
}

/** Makes the event private, or shared: nobody but [memberId], its owner, takes part in a private event. */
fun EventDraft.withPrivate(
    private: Boolean,
    memberId: String,
): EventDraft = copy(private = private, participantIds = if (private) participantIds.filter { it == memberId } else participantIds)

/** Ticks [memberId] as taking part, after those chosen, or leaves them out. */
fun EventDraft.withParticipant(
    memberId: String,
    chosen: Boolean,
): EventDraft =
    copy(
        participantIds =
            when {
                !chosen -> participantIds - memberId
                memberId in participantIds -> participantIds
                else -> participantIds + memberId
            },
    )

/** What the form shows on a field before it sends anything. */
enum class EventDraftProblem {
    NeedsTitle,

    /** The end is before the start; an all-day event may end on the day it starts. */
    EndsBeforeStart,

    /** A Birthday's year of birth is outside [EventDraft.birthYearRange]. */
    BirthYearNotAllowed,
}

/** What keeps [EventDraft] from being sent; none when it may be. */
fun EventDraft.problems(): Set<EventDraftProblem> =
    buildSet {
        if (title.isBlank()) add(EventDraftProblem.NeedsTitle)
        if (end < start) add(EventDraftProblem.EndsBeforeStart)
        val range = birthYearRange
        if (range != null && birthYear != null && birthYear !in range) add(EventDraftProblem.BirthYearNotAllowed)
    }

/** Whether the member changed anything since the form opened at [initial], so closing asks to discard it. */
fun EventDraft.hasChangesFrom(initial: EventDraft): Boolean = this != initial

private fun EventDraft.startText(): String = if (allDay) eventLocalDate(startDate) else eventLocalTime(start)

private fun EventDraft.endText(): String = if (allDay) eventLocalDate(endDate) else eventLocalTime(end)

/** A year of birth for a Birthday alone. */
private fun EventDraft.sentBirthYear(): Int? = birthYear.takeIf { category == EventCategory.Birthday }

/**
 * The new event, every field given, so the server's defaults never surprise the member. Its place is the text written
 * or the link picked, with the text empty, as an event has one or the other, never both.
 */
fun newEventOf(draft: EventDraft): NewCalendarEvent =
    NewCalendarEvent(
        title = draft.title.trim(),
        allDay = draft.allDay,
        start = draft.startText(),
        end = draft.endText(),
        description = draft.description.trim(),
        place = if (draft.placeKind == PlaceKind.Link) "" else draft.place.trim(),
        placeLink = draft.placeLink.takeIf { draft.placeKind == PlaceKind.Link },
        category = draft.category,
        timeZone = draft.timeZone.takeUnless { draft.allDay },
        participantIds = draft.participantIds,
        private = draft.private,
        repeat = draft.repeat,
        birthYear = draft.sentBirthYear(),
    )

private fun timesChanged(
    event: CalendarEvent,
    draft: EventDraft,
): Boolean =
    draft.allDay != event.allDay ||
        draft.start != eventLocalTimeOf(event.start) ||
        draft.end != eventLocalTimeOf(event.end) ||
        (!draft.allDay && draft.timeZone != event.timeZone)

/**
 * What the member changed in [event], alone: a field left as it was isn't sent; the times go together, and an
 * all-day event sends no zone, which the server can't clear. A repeat stopped, a year of birth emptied and a place
 * link cleared are sent as [FieldChange] of null; an event that stops being a Birthday drops its year of birth on
 * the server. The event's own place link, kept, is never sent, as the member may not know its item.
 */
fun changesOf(
    event: CalendarEvent,
    draft: EventDraft,
): CalendarEventChanges {
    val next = newEventOf(draft)
    val times = timesChanged(event, draft)
    val linkKept = (draft.placeKind == PlaceKind.Link && draft.keepsEventLink) || sameLink(next.placeLink, event.placeLink)
    return CalendarEventChanges(
        title = next.title.takeIf { it != event.title },
        description = next.description.takeIf { it != event.description },
        place = next.place.takeIf { it != event.place },
        category = next.category.takeIf { it != event.category },
        allDay = next.allDay.takeIf { times },
        start = next.start.takeIf { times },
        end = next.end.takeIf { times },
        timeZone = next.timeZone?.takeIf { times },
        participantIds = next.participantIds.takeIf { it.toSet() != keptParticipants(event).toSet() },
        repeat = FieldChange(next.repeat).takeIf { next.repeat != event.repeat },
        birthYear = FieldChange(next.birthYear).takeIf { draft.category == EventCategory.Birthday && next.birthYear != event.birthYear },
        placeLink = FieldChange(next.placeLink).takeUnless { linkKept },
    )
}

/** Whether nothing changed, so saving sends nothing and closes the form. */
val CalendarEventChanges.isEmpty: Boolean get() = this == CalendarEventChanges()

/** Whether a change or a delete of [event] asks which occurrences it is for: only a repeating one's. */
fun asksScope(event: CalendarEvent): Boolean = event.repeat != null

/** The scopes a delete offers: every one. */
val deleteScopes: List<EventScope> = EventScope.entries

/**
 * The scopes saving [changes] offers. A repeat or a year of birth changes for the series, never one occurrence
 * alone, unless the repeat moved only as moving the start moved it.
 */
fun changeScopes(
    event: CalendarEvent,
    draft: EventDraft,
    changes: CalendarEventChanges,
): List<EventScope> {
    val offersThis = changes.birthYear == null && (changes.repeat == null || repeatFollowsStart(event, draft))
    return if (offersThis) EventScope.entries else EventScope.entries - EventScope.This
}

/** Whether the repeat changed only as moving the start moved it, onto the new weekday or day of the month. */
private fun repeatFollowsStart(
    event: CalendarEvent,
    draft: EventDraft,
): Boolean = draft.repeat == event.repeat?.withFirstDate(eventLocalTimeOf(event.start).date, draft.startDate)

/** The changes [scope] sends: one occurrence alone keeps the series' repeat. */
fun changesFor(
    scope: EventScope,
    changes: CalendarEventChanges,
): CalendarEventChanges = if (scope == EventScope.This) changes.copy(repeat = null) else changes
