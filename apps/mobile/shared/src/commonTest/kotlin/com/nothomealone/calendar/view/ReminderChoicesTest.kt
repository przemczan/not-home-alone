package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.CalendarReminderSettings
import com.nothomealone.calendar.data.MyEventReminders
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.data.ReminderKind
import com.nothomealone.calendar.data.ReminderSource
import kotlinx.datetime.LocalTime
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ReminderChoicesTest {
    @Test
    fun aTimedOccurrenceOffersAtStartUpToOneWeekBefore() {
        assertEquals(
            listOf(0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080).map(ReminderChoice::Timed),
            reminderChoicesFor(ReminderKind.Timed),
        )
    }

    @Test
    fun anAllDayOccurrenceOffersOnTheDayUpToOneWeekBeforeAtTheTimeGiven() {
        val time = LocalTime(9, 30)
        assertEquals(
            listOf(0, 1, 2, 7).map { ReminderChoice.Day(it, time) },
            reminderChoicesFor(ReminderKind.AllDay, time),
        )
        assertEquals(LocalTime(18, 0), (reminderChoicesFor(ReminderKind.AllDay).first() as ReminderChoice.Day).time)
    }

    @Test
    fun eachKindOffersOnlyItsOwnChoices() {
        assertTrue(ReminderKind.Timed.offers(ReminderChoice.Timed(60)))
        assertFalse(ReminderKind.Timed.offers(ReminderChoice.Timed(45)))
        assertFalse(ReminderKind.Timed.offers(ReminderChoice.Day(1, LocalTime(8, 0))))
        assertTrue(ReminderKind.AllDay.offers(ReminderChoice.Day(7, LocalTime(8, 0))))
        assertFalse(ReminderKind.AllDay.offers(ReminderChoice.Day(3, LocalTime(8, 0))))
        assertFalse(ReminderKind.AllDay.offers(ReminderChoice.Timed(0)))
    }

    @Test
    fun minutesAreWordedInTheLargestWholeUnit() {
        assertEquals(ReminderAmount.AtStart, minutesAmount(0))
        assertEquals(ReminderAmount.Minutes(5), minutesAmount(5))
        assertEquals(ReminderAmount.Minutes(30), minutesAmount(30))
        assertEquals(ReminderAmount.Hours(1), minutesAmount(60))
        assertEquals(ReminderAmount.Hours(2), minutesAmount(120))
        assertEquals(ReminderAmount.Days(1), minutesAmount(1440))
        assertEquals(ReminderAmount.Days(2), minutesAmount(2880))
        assertEquals(ReminderAmount.Weeks(1), minutesAmount(10080))
    }

    @Test
    fun daysAreWordedAsOnTheDayDaysOrAWeek() {
        assertEquals(ReminderAmount.OnTheDay, daysAmount(0))
        assertEquals(ReminderAmount.Days(1), daysAmount(1))
        assertEquals(ReminderAmount.Days(2), daysAmount(2))
        assertEquals(ReminderAmount.Weeks(1), daysAmount(7))
    }

    @Test
    fun aChoiceIsAddedAtTheEndOrTakenOutAndNoMoreThanThree() {
        val chosen = listOf(ReminderChoice.Timed(10), ReminderChoice.Timed(60))
        assertEquals(chosen + ReminderChoice.Timed(1440), chosen.withReminder(ReminderChoice.Timed(1440), chosen = true))
        assertEquals(listOf(ReminderChoice.Timed(60)), chosen.withReminder(ReminderChoice.Timed(10), chosen = false))
        val three = chosen + ReminderChoice.Timed(0)
        assertEquals(three, three.withReminder(ReminderChoice.Timed(5), chosen = true))
    }

    @Test
    fun aDayChoiceTakesTheTimeOfTheLastDayChosenAndIsMatchedByItsDay() {
        val chosen = listOf(ReminderChoice.Day(1, LocalTime(9, 0)))
        assertEquals(
            chosen + ReminderChoice.Day(7, LocalTime(9, 0)),
            chosen.withReminder(ReminderChoice.Day(7, LocalTime(18, 0)), chosen = true),
        )
        assertEquals(emptyList(), chosen.withReminder(ReminderChoice.Day(1, LocalTime(18, 0)), chosen = false))
    }

    @Test
    fun theEditorStartsFromTheMembersOwnElseWhatTheyGetElseTheServersDefault() {
        val own = listOf(ReminderChoice.Timed(5))
        val default = listOf(ReminderChoice.Timed(60))
        assertEquals(own, startingReminderChoices(MyEventReminders(own, ReminderKind.Timed, ReminderSource.Own, own)))
        assertEquals(default, startingReminderChoices(MyEventReminders(null, ReminderKind.Timed, ReminderSource.Default, default)))
        assertEquals(
            listOf(ReminderChoice.Day(1, LocalTime(18, 0))),
            startingReminderChoices(MyEventReminders(emptyList(), ReminderKind.AllDay, ReminderSource.Own, emptyList())),
        )
    }

    @Test
    fun aNewEventsDefaultIsTheBirthdaysElseItsKindsForAMemberTakingPart() {
        val timed = ReminderChoice.Timed(60)
        val allDay = ReminderChoice.Day(1, LocalTime(18, 0))
        val birthdays = ReminderChoice.Day(0, LocalTime(8, 0))
        val settings = CalendarReminderSettings(timed = timed, allDay = allDay, birthdays = birthdays)
        assertEquals(listOf(timed), defaultRemindersFor(settings, ReminderKind.Timed, birthday = false, takingPart = true))
        assertEquals(listOf(allDay), defaultRemindersFor(settings, ReminderKind.AllDay, birthday = false, takingPart = true))
        assertEquals(listOf(birthdays), defaultRemindersFor(settings, ReminderKind.AllDay, birthday = true, takingPart = false))
        assertEquals(emptyList(), defaultRemindersFor(settings, ReminderKind.Timed, birthday = false, takingPart = false))
    }
}
