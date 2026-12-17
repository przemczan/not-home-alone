package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.CalendarItem
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.EventParticipant
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.repeat.Repeat
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Instant

/** The records the calendar's view rules are tested on. */
object CalendarViewFixtures {
    val WARSAW: TimeZone = TimeZone.of("Europe/Warsaw")
    val NEW_YORK: TimeZone = TimeZone.of("America/New_York")
    const val EVENT_ID = "0b7a3c52-4f0e-4a8e-9d55-2f6d6c1e9a10"

    fun member(
        id: String,
        colour: String,
        state: MemberState = MemberState.Active,
    ): Member = Member(id = id, displayName = id, colour = colour, avatarUrl = null, state = state)

    /** Swimming, Monday 19 October 2026 from 18:00 to 19:00 in Warsaw, Bob taking part. */
    fun occurrence(
        eventId: String = EVENT_ID,
        occurrence: String? = null,
        title: String = "Swimming",
        category: EventCategory = EventCategory.Other,
        private: Boolean = false,
        ownerId: String = "ann",
        participantIds: List<String> = listOf("bob"),
        allDay: Boolean = false,
        start: String = "2026-10-19T18:00",
        end: String = "2026-10-19T19:00",
        startsAt: String? = "2026-10-19T16:00:00Z",
        endsAt: String? = "2026-10-19T17:00:00Z",
        turns: Int? = null,
    ): CalendarItem.Occurrence =
        CalendarItem.Occurrence(
            eventId = eventId,
            occurrence = occurrence,
            title = title,
            place = "",
            category = category,
            private = private,
            ownerId = ownerId,
            participantIds = participantIds,
            repeats = occurrence != null,
            allDay = allDay,
            start = start,
            end = end,
            timeZone = if (allDay) null else WARSAW.id,
            startsAt = startsAt?.let(Instant::parse),
            endsAt = endsAt?.let(Instant::parse),
            turns = turns,
        )

    /** An all-day occurrence from [first] to [last]. */
    fun allDay(
        first: String,
        last: String,
        title: String = "Holiday",
        eventId: String = EVENT_ID,
    ): CalendarItem.Occurrence =
        occurrence(eventId = eventId, title = title, allDay = true, start = first, end = last, startsAt = null, endsAt = null)

    fun profileBirthday(
        memberId: String,
        date: String,
        turns: Int? = null,
    ): CalendarItem.ProfileBirthday =
        CalendarItem.ProfileBirthday(
            id = "birthday-$memberId",
            memberId = memberId,
            displayName = memberId,
            date = LocalDate.parse(date),
            turns = turns,
        )

    /** An event as the event screen loads it: Swimming as [occurrence] has it, owned by Ann. */
    fun event(
        allDay: Boolean = false,
        start: String = "2026-10-19T18:00",
        end: String = "2026-10-19T19:00",
        category: EventCategory = EventCategory.Other,
        repeat: Repeat? = null,
        occurrence: String? = null,
        birthYear: Int? = null,
        participants: List<EventParticipant> = listOf(EventParticipant("bob", "Bob", removed = false)),
    ): CalendarEvent =
        CalendarEvent(
            id = EVENT_ID,
            occurrence = occurrence,
            title = "Swimming",
            description = "",
            place = "",
            category = category,
            private = false,
            ownerId = "ann",
            participants = participants,
            allDay = allDay,
            start = start,
            end = end,
            timeZone = if (allDay) null else WARSAW.id,
            startsAt = null,
            endsAt = null,
            repeat = repeat,
            changed = false,
            birthYear = birthYear,
        )
}
