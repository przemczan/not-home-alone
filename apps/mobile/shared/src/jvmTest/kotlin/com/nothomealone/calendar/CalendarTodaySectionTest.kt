package com.nothomealone.calendar

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.data.UpcomingBirthday
import com.nothomealone.calendar.data.createEventOn
import com.nothomealone.calendar.ui.today.CalendarTodayUiState
import com.nothomealone.calendar.ui.today.CalendarTodayViewModel
import com.nothomealone.calendar.ui.today.calendarTodayContent
import com.nothomealone.calendar.view.AllDayItem
import com.nothomealone.calendar.view.EVENT_TITLE_MAX_LENGTH
import com.nothomealone.calendar.view.StartsIn
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.calendar.view.calendarTodayOf
import com.nothomealone.calendar.view.startOf
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.TodayOption
import com.nothomealone.modules.TodaySectionState
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import kotlinx.datetime.DatePeriod
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.LocalTime
import kotlinx.datetime.plus
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull

/** The calendar's part of Today: what it shows as the day goes on, what its rows and options open, and what it adds. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class CalendarTodaySectionTest {
    private val today = CalendarStates.today
    private val gym = event("Gym", "07:00", "08:00")
    private val piano = event("Piano", "16:00", "17:00", place = "Music school")
    private val choir = event("Choir", "18:30", "19:30")
    private val holiday =
        event("Holiday", "00:00", "00:00").copy(allDay = true, end = startOf(today.plus(DatePeriod(days = 1))))
    private val olaToday = UpcomingBirthday.Profile("m4", "Ola", today, turns = 9)

    @Test
    fun theNextEventCountsDownThenGivesWayToTheOneAfterIt() {
        val events = listOf(holiday, gym, piano, choir)
        val birthdays = listOf(olaToday) + CalendarStates.birthdays

        fun at(time: String) = calendarTodayOf(events, birthdays, LocalDateTime(today, LocalTime.parse(time)))

        val noon = at("12:00")
        assertEquals(piano to StartsIn.Hours(4), noon.next?.let { it.event to it.startsIn })
        assertEquals(listOf(choir), noon.later)
        assertEquals(listOf(AllDayItem.Birthday(olaToday), AllDayItem.Event(holiday)), noon.allDay)

        assertEquals(StartsIn.Hours(2), at("14:30").next?.startsIn)
        assertEquals(StartsIn.Hours(1), at("15:00").next?.startsIn)
        assertEquals(StartsIn.Minutes(1), at("15:59:30").next?.startsIn)
        assertEquals(piano to StartsIn.Now, at("16:59").next?.let { it.event to it.startsIn })
        assertEquals(choir, at("17:00").next?.event)
        assertNull(at("19:30").next)
    }

    @Test
    fun theSectionShowsTheCardTheRowsAndTheNearestBirthday() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            val opened = mutableListOf<Any>()
            var options = emptyList<TodayOption>()
            setContent {
                CalendarStates.Host {
                    val content = calendarTodayContent(stateOf(listOf(gym, piano, choir)), RecordingNavigator(opened), onRetry = {})
                    options = content.options
                    Column {
                        content.first?.invoke()
                        content.rows?.invoke()
                    }
                }
            }
            waitFor(hasText("In 4 hours"))
            onNode(hasText("16:00 · Music school")).assertExists()
            onNode(hasText("Gym")).assertDoesNotExist()
            onNode(hasText("Later today")).assertExists()
            clickOnUiThread(hasText("Choir"))

            val birthdays = options.single()
            assertEquals("Upcoming birthdays" to "Babcia's birthday tomorrow", birthdays.text to birthdays.value)
            runOnUiThread(birthdays.onClick)
            assertEquals(listOf("/calendar/events/Choir", UpcomingBirthdaysRoute), opened)
        }

    @Test
    fun theSectionStandsAsItsLoadsAndTheDayDo() {
        val failure = IllegalStateException("offline")
        // Babcia's birthday is tomorrow, so it shows in the options alone.
        val over = stateOf(listOf(gym))
        assertEquals(TodaySectionState.Empty, over.sectionState)
        assertEquals(TodaySectionState.Shown, stateOf(listOf(piano)).sectionState)
        assertEquals(TodaySectionState.Loading, over.copy(birthdays = LoadState.Loading).sectionState)

        val failed = over.copy(events = LoadState.Error(failure), birthdays = LoadState.Error(failure))
        assertEquals(TodaySectionState.Failed, failed.sectionState)
        assertEquals(true, failed.shown?.isEmpty)

        val stale = over.copy(events = LoadState.Content(listOf(piano), FakeCalendarRepository.LOADED_AT, staleError = failure))
        assertEquals(TodaySectionState.Failed, stale.sectionState)
        assertEquals(piano, stale.shown?.next?.event)
    }

    @Test
    fun itLoadsTodaysEventsAndTheWeeksBirthdays() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        try {
            val repository = FakeCalendarRepository(CalendarStates.items)
            val viewModel =
                CalendarTodayViewModel(
                    repository = repository,
                    membersRepository = FakeMembersRepository(),
                    permissions = flowOf(CalendarFixture.editor),
                    clock = CalendarFixture.clock,
                    zone = CalendarStates.zone,
                )

            val state = runBlocking { withTimeout(5_000) { viewModel.uiState.first { it.sectionState == TodaySectionState.Shown } } }

            assertEquals(LocalDate(2026, 12, 21) to LocalDate(2026, 12, 27), repository.birthdayRanges.last())
            assertEquals(
                "Piano",
                state.shown
                    ?.next
                    ?.event
                    ?.title,
            )
            assertEquals("m1", state.memberId)
        } finally {
            Dispatchers.resetMain()
        }
    }

    @Test
    fun aTypedTitleBecomesAnEventAllOfTheDay() =
        runBlocking {
            val repository = CalendarFixture.repository()

            suspend fun add(title: String) = repository.createEventOn(CalendarStates.today, title, CalendarFixture.NOW, CalendarStates.zone)

            add("Bins out")
            val made = repository.created.single()
            assertEquals(listOf("Bins out", "2026-12-21", "2026-12-21"), listOf(made.title, made.start, made.end))
            assertEquals(true to emptyList<String>(), made.allDay to made.participantIds)

            assertFailsWith<IllegalArgumentException> { add("a".repeat(EVENT_TITLE_MAX_LENGTH + 1)) }
            repository.failure = IllegalStateException("offline")
            assertFailsWith<IllegalStateException> { add("Bins out") }
            assertEquals(1, repository.created.size)
        }

    /** Monday 21 December at 12:00 with [events] today, and [CalendarStates.birthdays] ahead. */
    private fun stateOf(events: List<ViewEvent>): CalendarTodayUiState =
        CalendarTodayUiState(
            now = LocalDateTime(today, LocalTime(12, 0)),
            events = LoadState.Content(events, FakeCalendarRepository.LOADED_AT),
            birthdays = LoadState.Content(CalendarStates.birthdays, FakeCalendarRepository.LOADED_AT),
            members = CalendarFixture.members.associateBy { it.id },
            memberId = CalendarFixture.editor.memberId,
        )

    private fun event(
        title: String,
        from: String,
        to: String,
        place: String = "",
    ): ViewEvent =
        ViewEvent(
            target = ViewTarget.Event(title, occurrence = null),
            title = title,
            place = place,
            allDay = false,
            start = LocalDateTime(today, LocalTime.parse(from)),
            end = LocalDateTime(today, LocalTime.parse(to)),
            colour = "pink",
            dots = listOf("pink"),
            private = false,
            birthday = false,
            turns = null,
            participantIds = listOf("m4"),
        )

    /** Records what is opened: a route pushed, or a link's path. */
    private class RecordingNavigator(
        private val opened: MutableList<Any>,
    ) : ShellNavigator {
        override fun push(route: Any) {
            opened += route
        }

        override fun back() = Unit

        override fun openModule(moduleKey: String) = Unit

        override fun openNotifications() = Unit

        override fun openLink(path: String) {
            opened += path
        }
    }
}
