package com.nothomealone.calendar

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.UpcomingBirthday
import com.nothomealone.calendar.ui.birthdays.UpcomingBirthdaysContent
import com.nothomealone.calendar.ui.birthdays.UpcomingBirthdaysViewModel
import com.nothomealone.calendar.ui.components.birthdayTag
import com.nothomealone.calendar.ui.today.CalendarTodayCardContent
import com.nothomealone.calendar.ui.today.CalendarTodayUiState
import com.nothomealone.calendar.ui.today.CalendarTodayViewModel
import com.nothomealone.calendar.view.BirthdayMonth
import com.nothomealone.data.cache.LoadState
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
import kotlinx.datetime.LocalDate
import kotlinx.datetime.Month
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Upcoming birthdays and the birthdays on Today's card: what they ask for, how they group, and what a tap opens. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class UpcomingBirthdaysScreenTest {
    private val repository = FakeCalendarRepository(CalendarStates.items)

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        repository.birthdaysState.value = LoadState.Content(CalendarStates.birthdays, FakeCalendarRepository.LOADED_AT)
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    @Test
    fun theScreenAsksForTwelveMonthsAndGroupsThemByMonth() {
        val viewModel =
            UpcomingBirthdaysViewModel(
                repository = repository,
                membersRepository = FakeMembersRepository(),
                permissions = flowOf(CalendarFixture.viewer),
                clock = CalendarFixture.clock,
                zone = CalendarStates.zone,
            )

        val state = runBlocking { withTimeout(5_000) { viewModel.uiState.first { it.months is LoadState.Content } } }

        assertEquals(LocalDate(2026, 12, 21) to LocalDate(2027, 12, 20), repository.birthdayRanges.last())
        val months = (state.months as LoadState.Content<List<BirthdayMonth>>).data
        assertEquals(listOf(2026 to Month.DECEMBER, 2027 to Month.MARCH, 2027 to Month.MAY), months.map { it.year to it.month })
        assertEquals(3, months.first().birthdays.size)
        runBlocking { viewModel.refresh() }
        assertEquals("birthdays 2026-12-21 2027-12-20", repository.refreshes.last())
    }

    @Test
    fun todaysCardKeepsTheWeeksNearestBirthdays() {
        val viewModel =
            CalendarTodayViewModel(
                repository = repository,
                membersRepository = FakeMembersRepository(),
                permissions = flowOf(CalendarFixture.editor),
                clock = CalendarFixture.clock,
                zone = CalendarStates.zone,
            )

        val state = runBlocking { withTimeout(5_000) { viewModel.uiState.first { it.birthdays is LoadState.Content } } }

        assertEquals(LocalDate(2026, 12, 21) to LocalDate(2026, 12, 27), repository.birthdayRanges.last())
        // The fake answers every range alike: the card names the first three, as the server answers the week alone.
        assertEquals(CalendarStates.birthdays.take(3), (state.birthdays as LoadState.Content).data)
        assertEquals("m1", state.memberId)
    }

    @Test
    fun todaysCardHasNoContentWithNoEventsAndNoBirthdays() {
        val viewModel =
            CalendarTodayViewModel(
                repository = FakeCalendarRepository(),
                membersRepository = FakeMembersRepository(),
                permissions = flowOf(CalendarFixture.editor),
                clock = CalendarFixture.clock,
                zone = CalendarStates.zone,
            )

        assertEquals(false, runBlocking { withTimeout(5_000) { viewModel.hasContent.first { it != null } } })
        // A birthday alone this week is enough to show the card.
        val withBirthday = CalendarStates.todayCard().copy(events = LoadState.Content(emptyList(), FakeCalendarRepository.LOADED_AT))
        assertEquals(true, withBirthday.hasContent)
        assertEquals(null, withBirthday.copy(events = LoadState.Loading).hasContent)
    }

    private fun upcoming(
        permissions: CalendarPermissions,
        opened: MutableList<UpcomingBirthday> = mutableListOf(),
        added: MutableList<Unit> = mutableListOf(),
    ) = runDesktopComposeUiTest(width = 360, height = 1400) {
        setContent {
            CalendarStates.Host {
                UpcomingBirthdaysContent(
                    uiState = CalendarStates.upcomingBirthdays(permissions),
                    onBack = {},
                    onOpen = { opened += it },
                    onAdd = { added += Unit },
                    onRefresh = {},
                )
            }
        }
        waitFor(hasTestTag("birthdays-list"))
        listOf("birthdays-month-2026-12", "birthdays-month-2027-3", "birthdays-month-2027-5").forEach {
            onNode(hasTestTag(it)).assertExists()
        }
        // Tomorrow's birthday says so; a later one its day, with the age turned when it is known.
        onNode(hasText("Tomorrow")).assertExists()
        onNode(hasText("Saturday 26 December · Turns 9")).assertExists()

        CalendarStates.birthdays.take(3).forEach { onNode(hasTestTag(birthdayTag(it))).performClick() }
        if (permissions.mayEdit) onNode(hasTestTag("birthdays-add")).performClick()
        assertEquals(permissions.mayEdit, onAllNodes(hasTestTag("birthdays-add")).fetchSemanticsNodes().isNotEmpty())
        assertEquals(CalendarStates.birthdays.take(3), opened)
        assertEquals(if (permissions.mayEdit) 1 else 0, added.size)
    }

    @Test
    fun eachRowOpensItsBirthdayAndAnEditorAddsOne() = upcoming(CalendarFixture.editor)

    @Test
    fun withViewOnlyThereIsNoAddBirthday() = upcoming(CalendarFixture.viewer)

    @Test
    fun withNoBirthdaysTheScreenSaysSo() =
        runDesktopComposeUiTest(width = 360, height = 780) {
            setContent {
                CalendarStates.Host {
                    UpcomingBirthdaysContent(
                        uiState = CalendarStates.upcomingBirthdays(shown = emptyList()),
                        onBack = {},
                        onOpen = {},
                        onAdd = {},
                        onRefresh = {},
                    )
                }
            }
            waitFor(hasTestTag("birthdays-none"))
            onNode(hasText("No birthdays in the next 12 months")).assertExists()
        }

    @Test
    fun todaysCardCountsTheDaysAndLeadsToAllBirthdays() =
        runDesktopComposeUiTest(width = 360, height = 1400) {
            val opened = mutableListOf<UpcomingBirthday>()
            var showAll = 0
            var state: CalendarTodayUiState by mutableStateOf(CalendarStates.todayCard())
            setContent {
                CalendarStates.Host {
                    CalendarTodayCardContent(
                        uiState = state,
                        onOpenCalendar = {},
                        onOpenEvent = {},
                        onOpenBirthday = { opened += it },
                        onShowAllBirthdays = { showAll++ },
                        onRetry = {},
                    )
                }
            }
            waitFor(hasTestTag("today-calendar-birthdays"))
            onNode(hasText("Tomorrow")).assertExists()
            onNode(hasText("In 5 days")).assertExists()
            onNode(hasTestTag(birthdayTag(CalendarStates.birthdays[1]))).performClick()
            onNode(hasTestTag("today-calendar-birthdays-all")).performClick()
            assertEquals(listOf(CalendarStates.birthdays[1]), opened)
            assertEquals(1, showAll)

            // With no birthday this week the section isn't there.
            state = state.copy(birthdays = LoadState.Content(emptyList(), FakeCalendarRepository.LOADED_AT))
            waitForIdle()
            assertTrue(onAllNodes(hasTestTag("today-calendar-birthdays")).fetchSemanticsNodes().isEmpty())
        }
}
