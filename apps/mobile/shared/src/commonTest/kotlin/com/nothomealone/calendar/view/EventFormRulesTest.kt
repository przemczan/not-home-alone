package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.CalendarEventChanges
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.EventParticipant
import com.nothomealone.calendar.data.EventScope
import com.nothomealone.calendar.data.NewCalendarEvent
import com.nothomealone.calendar.view.CalendarViewFixtures.NEW_YORK
import com.nothomealone.calendar.view.CalendarViewFixtures.WARSAW
import com.nothomealone.calendar.view.CalendarViewFixtures.event
import com.nothomealone.data.api.FieldChange
import com.nothomealone.repeat.Repeat
import com.nothomealone.repeat.RepeatEnd
import com.nothomealone.time.deviceTimeZone
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.LocalTime
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Instant

class EventFormRulesTest {
    // 09:20 in Warsaw on Thursday 17 December 2026.
    private val now = Instant.parse("2026-12-17T08:20:00Z")
    private val family = "Europe/Warsaw"

    private fun day(text: String) = LocalDate.parse(text)

    private fun time(text: String) = LocalTime.parse(text)

    private val weeklyOnMondayAndFriday = Repeat.Weekly(1, setOf(DayOfWeek.MONDAY, DayOfWeek.FRIDAY), RepeatEnd.Never)

    @Test
    fun aNewEventStartsAtTheNextWholeHourInTheFamilysZoneForAnHour() {
        val draft = newEventDraft(now, family)

        assertEquals(day("2026-12-17"), draft.startDate)
        assertEquals(time("10:00"), draft.startTime)
        assertEquals(day("2026-12-17"), draft.endDate)
        assertEquals(time("11:00"), draft.endTime)
        assertEquals(family, draft.timeZone)
        assertEquals(EventCategory.Event, draft.category)
        assertFalse(draft.allDay)
        assertEquals(emptyList(), draft.participantIds)
        assertNull(draft.repeat)
    }

    @Test
    fun theNextWholeHourMayBeTomorrow() {
        val draft = newEventDraft(Instant.parse("2026-12-17T22:40:00Z"), family)

        assertEquals(LocalDateTime.parse("2026-12-18T00:00"), draft.start)
        assertEquals(LocalDateTime.parse("2026-12-18T01:00"), draft.end)
    }

    @Test
    fun aFamilyZoneThisPhoneDoesNotKnowStartsAtThePhonesNextWholeHour() {
        val draft = newEventDraft(now, "Mars/Olympus_Mons")

        assertEquals(nextWholeHour(now, deviceTimeZone()), draft.start)
        // The server knows the family's zone, so the event is still sent in it.
        assertEquals("Mars/Olympus_Mons", draft.timeZone)
    }

    @Test
    fun aTimePickedOnTheGridIsMovedToTheFamilysClock() {
        val picked = newEventStartAt(LocalDateTime.parse("2026-12-18T12:00"), NEW_YORK, WARSAW)
        val draft = newEventDraft(now, family, picked)

        assertEquals(LocalDateTime.parse("2026-12-18T18:00"), picked.clock)
        assertFalse(draft.allDay)
        assertEquals(LocalDateTime.parse("2026-12-18T19:00"), draft.end)
    }

    @Test
    fun anEventUntilMidnightMadeAllDayIsOneDayAndTimedAgainLastsAnHour() {
        val evening = newEventDraft(now, family, NewEventStart.At(LocalDateTime.parse("2026-12-18T23:00")))
        assertEquals(day("2026-12-19"), evening.endDate)

        val allDay = evening.withAllDay(true)

        assertEquals(day("2026-12-18") to day("2026-12-18"), allDay.startDate to allDay.endDate)
        assertEquals(evening, allDay.withAllDay(false))
    }

    @Test
    fun anEventAllOfADayIsThatDayAloneAndLastsAnHourOnceTimed() {
        val draft = newEventDraft(now, family, NewEventStart.AllDay(day("2026-12-27")), title = "Film night?")

        assertEquals("Film night?", draft.title)
        assertTrue(draft.allDay)
        assertEquals(day("2026-12-27") to day("2026-12-27"), draft.startDate to draft.endDate)
        val timed = draft.withAllDay(false)
        assertEquals(LocalDateTime.parse("2026-12-27T09:00") to LocalDateTime.parse("2026-12-27T10:00"), timed.start to timed.end)
    }

    @Test
    fun aNewBirthdayTakesItsWholeDayAndComesBackEveryYear() {
        val draft = newEventDraft(now, family, NewEventStart.At(LocalDateTime.parse("2026-12-18T14:00")), EventCategory.Birthday)

        assertEquals(EventCategory.Birthday, draft.category)
        assertTrue(draft.allDay)
        assertEquals(draft.startDate, draft.endDate)
        assertEquals(Repeat.Yearly(1, RepeatEnd.Never), draft.repeat)
    }

    @Test
    fun anEventEditedIntoABirthdayKeepsItsTimesAndRepeat() {
        val draft = eventDraftOf(event(), family).withCategory(EventCategory.Birthday, isNew = false)

        assertEquals(EventCategory.Birthday, draft.category)
        assertFalse(draft.allDay)
        assertNull(draft.repeat)
    }

    @Test
    fun anEventIsHeldAsTheFormShowsIt() {
        val held =
            eventDraftOf(
                event(
                    participants =
                        listOf(
                            EventParticipant("bob", "Bob", removed = false),
                            EventParticipant("gone", "Gone", removed = true),
                        ),
                ),
                family,
            )

        assertEquals(LocalDateTime.parse("2026-10-19T18:00"), held.start)
        assertEquals(LocalDateTime.parse("2026-10-19T19:00"), held.end)
        assertEquals("Europe/Warsaw", held.timeZone)
        assertEquals(listOf("bob"), held.participantIds)
    }

    @Test
    fun anAllDayEventIsHeldWithTimesForWhenItIsMadeTimed() {
        val held = eventDraftOf(event(allDay = true, start = "2026-12-24", end = "2026-12-26"), "America/New_York")

        assertEquals(day("2026-12-24"), held.startDate)
        assertEquals(day("2026-12-26"), held.endDate)
        assertEquals(time("09:00"), held.startTime)
        assertEquals(time("10:00"), held.endTime)
        assertEquals("America/New_York", held.timeZone)
    }

    @Test
    fun theEndFollowsTheStartKeepingTheEventsLength() {
        val draft = eventDraftOf(event(), family)

        val later = draft.withStart(time = time("20:30"))
        assertEquals(LocalDateTime.parse("2026-10-19T21:30"), later.end)

        val overnight = draft.withStart(time = time("23:30"))
        assertEquals(LocalDateTime.parse("2026-10-20T00:30"), overnight.end)

        val allDay = eventDraftOf(event(allDay = true, start = "2026-12-24", end = "2026-12-26"), family)
        assertEquals(day("2027-01-02"), allDay.withStart(date = day("2026-12-31")).endDate)
    }

    @Test
    fun aRepeatStaysOnTheStartsWeekdayOrDay() {
        val weekly = eventDraftOf(event(repeat = weeklyOnMondayAndFriday), family)
        val monthly = eventDraftOf(event(repeat = Repeat.Monthly(1, 19, RepeatEnd.Never)), family)

        // Monday 19 October moves to Wednesday 21 October.
        assertEquals(
            Repeat.Weekly(1, setOf(DayOfWeek.WEDNESDAY, DayOfWeek.FRIDAY), RepeatEnd.Never),
            weekly.withStart(date = day("2026-10-21")).repeat,
        )
        assertEquals(Repeat.Monthly(1, 21, RepeatEnd.Never), monthly.withStart(date = day("2026-10-21")).repeat)
        assertEquals(monthly.repeat, monthly.withStart(time = time("07:00")).repeat)
    }

    @Test
    fun aDraftNeedsATitleAndAnEndNotBeforeItsStart() {
        val draft = eventDraftOf(event(), family)

        assertEquals(emptySet(), draft.problems())
        assertEquals(setOf(EventDraftProblem.NeedsTitle), draft.copy(title = "  ").problems())
        assertEquals(setOf(EventDraftProblem.EndsBeforeStart), draft.copy(endTime = time("17:59")).problems())
        // An all-day event may end on the day it starts, whatever its kept times.
        assertEquals(emptySet(), draft.copy(allDay = true, endTime = time("08:00")).problems())
        assertEquals(setOf(EventDraftProblem.EndsBeforeStart), draft.copy(allDay = true, endDate = day("2026-10-18")).problems())
    }

    @Test
    fun aBirthdaysYearOfBirthIsFrom1900ToTheYearItStarts() {
        val birthday = newEventDraft(now, family, category = EventCategory.Birthday).copy(title = "Grandma")

        assertEquals(1900..2026, birthday.birthYearRange)
        assertNull(birthday.copy(category = EventCategory.Anniversary).birthYearRange)
        assertEquals(emptySet(), birthday.copy(birthYear = 1900).problems())
        assertEquals(emptySet(), birthday.copy(birthYear = 2026).problems())
        assertEquals(setOf(EventDraftProblem.BirthYearNotAllowed), birthday.copy(birthYear = 1899).problems())
        assertEquals(setOf(EventDraftProblem.BirthYearNotAllowed), birthday.copy(birthYear = 2027).problems())
    }

    @Test
    fun aDraftHasChangesOnceTheMemberChangedSomething() {
        val initial = newEventDraft(now, family)

        assertFalse(initial.hasChangesFrom(initial))
        assertTrue(initial.copy(title = "Swimming").hasChangesFrom(initial))
    }

    @Test
    fun aNewEventSendsEveryFieldTrimmed() {
        val draft =
            newEventDraft(now, family)
                .copy(title = " Swimming ", place = " Pool ", description = " Bring towels ", birthYear = 1990)
                .withParticipant("bob", chosen = true)

        assertEquals(
            NewCalendarEvent(
                title = "Swimming",
                allDay = false,
                start = "2026-12-17T10:00",
                end = "2026-12-17T11:00",
                description = "Bring towels",
                place = "Pool",
                category = EventCategory.Event,
                timeZone = family,
                participantIds = listOf("bob"),
                private = false,
                repeat = null,
                // A year of birth is a Birthday's alone.
                birthYear = null,
            ),
            newEventOf(draft),
        )
    }

    @Test
    fun anAllDayEventSendsDatesWithoutAZone() {
        val sent = newEventOf(newEventDraft(now, family, category = EventCategory.Birthday).copy(title = "Grandma", birthYear = 1946))

        assertEquals("2026-12-17", sent.start)
        assertEquals("2026-12-17", sent.end)
        assertNull(sent.timeZone)
        assertEquals(1946, sent.birthYear)
    }

    @Test
    fun aPrivateEventHasNobodyElseTakingPart() {
        val draft = newEventDraft(now, family).withParticipant("me", true).withParticipant("bob", true)

        assertEquals(listOf("me"), draft.withPrivate(true, memberId = "me").participantIds)
        assertEquals(listOf("me", "bob"), draft.withPrivate(false, memberId = "me").participantIds)
        assertEquals(listOf("bob"), draft.withParticipant("me", false).participantIds)
    }

    @Test
    fun nothingChangedSendsNothing() {
        val original = event(participants = listOf(EventParticipant("bob", "Bob", false), EventParticipant("ann", "Ann", false)))
        val draft = eventDraftOf(original, family)

        assertTrue(changesOf(original, draft).isEmpty)
        // The order of who takes part is no change.
        assertTrue(changesOf(original, draft.copy(participantIds = listOf("ann", "bob"))).isEmpty)
    }

    @Test
    fun aChangeSendsItsFieldAlone() {
        val original = event()
        val draft = eventDraftOf(original, family)

        assertEquals(CalendarEventChanges(title = "Gym"), changesOf(original, draft.copy(title = "Gym ")))
        assertEquals(CalendarEventChanges(participantIds = emptyList()), changesOf(original, draft.withParticipant("bob", false)))
    }

    @Test
    fun theTimesGoTogether() {
        val original = event()
        val draft = eventDraftOf(original, family)

        assertEquals(
            CalendarEventChanges(allDay = false, start = "2026-10-19T18:30", end = "2026-10-19T19:30", timeZone = family),
            changesOf(original, draft.withStart(time = time("18:30"))),
        )
        assertEquals(
            CalendarEventChanges(
                allDay = false,
                start = "2026-10-19T18:00",
                end = "2026-10-19T19:00",
                timeZone = "America/New_York",
            ),
            changesOf(original, draft.copy(timeZone = "America/New_York")),
        )
        // An all-day event has no zone to send.
        assertEquals(
            CalendarEventChanges(allDay = true, start = "2026-10-19", end = "2026-10-19"),
            changesOf(original, draft.copy(allDay = true)),
        )
    }

    @Test
    fun aRepeatStoppedAndAYearOfBirthEmptiedAreSentAsNone() {
        val birthday =
            event(
                allDay = true,
                start = "2026-12-24",
                end = "2026-12-24",
                category = EventCategory.Birthday,
                repeat = Repeat.Yearly(1, RepeatEnd.Never),
                birthYear = 1946,
            )
        val draft = eventDraftOf(birthday, family)

        assertEquals(CalendarEventChanges(repeat = FieldChange(null)), changesOf(birthday, draft.copy(repeat = null)))
        assertEquals(CalendarEventChanges(birthYear = FieldChange(null)), changesOf(birthday, draft.copy(birthYear = null)))
        assertEquals(CalendarEventChanges(birthYear = FieldChange(1950)), changesOf(birthday, draft.copy(birthYear = 1950)))
        // An event that stops being a Birthday drops its year of birth on the server.
        assertEquals(
            CalendarEventChanges(category = EventCategory.Holiday),
            changesOf(birthday, draft.copy(category = EventCategory.Holiday, birthYear = null)),
        )
    }

    @Test
    fun onlyARepeatingEventAsksWhichOccurrences() {
        assertFalse(asksScope(event()))
        assertTrue(asksScope(event(repeat = weeklyOnMondayAndFriday)))
        assertEquals(listOf(EventScope.This, EventScope.Following, EventScope.Series), deleteScopes)
    }

    @Test
    fun oneOccurrenceAloneKeepsTheSeriesRepeat() {
        val repeating = event(repeat = weeklyOnMondayAndFriday, occurrence = "2026-10-19T18:00")
        val draft = eventDraftOf(repeating, family).withStart(date = day("2026-10-20"))
        val changes = changesOf(repeating, draft)

        assertEquals(
            FieldChange(Repeat.Weekly(1, setOf(DayOfWeek.TUESDAY, DayOfWeek.FRIDAY), RepeatEnd.Never)),
            changes.repeat,
        )
        // The repeat moved only with the start, so this occurrence may move alone, without it.
        assertEquals(EventScope.entries, changeScopes(repeating, draft, changes))
        assertNull(changesFor(EventScope.This, changes).repeat)
        assertEquals("2026-10-20T18:00", changesFor(EventScope.This, changes).start)
        assertEquals(changes, changesFor(EventScope.Following, changes))
        assertEquals(changes, changesFor(EventScope.Series, changes))
    }

    @Test
    fun aRepeatOrAYearOfBirthChangesNeverForOneOccurrenceAlone() {
        val repeating = event(repeat = weeklyOnMondayAndFriday, occurrence = "2026-10-19T18:00")
        val everyDay = eventDraftOf(repeating, family).copy(repeat = Repeat.Daily(1, RepeatEnd.Never))
        val birthday = event(category = EventCategory.Birthday, repeat = Repeat.Yearly(1, RepeatEnd.Never), birthYear = 1946)
        val olderDraft = eventDraftOf(birthday, family).copy(birthYear = 1945)

        assertEquals(listOf(EventScope.Following, EventScope.Series), changeScopes(repeating, everyDay, changesOf(repeating, everyDay)))
        assertEquals(listOf(EventScope.Following, EventScope.Series), changeScopes(birthday, olderDraft, changesOf(birthday, olderDraft)))
        assertEquals(
            EventScope.entries,
            changeScopes(repeating, eventDraftOf(repeating, family).copy(title = "Gym"), CalendarEventChanges(title = "Gym")),
        )
    }
}
