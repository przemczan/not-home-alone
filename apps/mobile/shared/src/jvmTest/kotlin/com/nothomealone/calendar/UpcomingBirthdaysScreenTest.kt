package com.nothomealone.calendar

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.data.UpcomingBirthday
import com.nothomealone.calendar.ui.birthdays.BirthdaysActions
import com.nothomealone.calendar.ui.birthdays.UpcomingBirthdaysContent
import com.nothomealone.calendar.ui.birthdays.UpcomingBirthdaysUiState
import com.nothomealone.calendar.ui.birthdays.UpcomingBirthdaysViewModel
import com.nothomealone.calendar.ui.components.birthdayTag
import com.nothomealone.calendar.view.BirthdayMonth
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.states.OfflineState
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

/** Upcoming birthdays: what it asks for, how it groups them, and what a tap opens. */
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
                offlineState = OfflineState(JvmNetworkMonitor()),
            )

        val state = runBlocking { withTimeout(5_000) { viewModel.uiState.first { it.months is LoadState.Content } } }

        assertEquals(LocalDate(2026, 12, 21) to LocalDate(2027, 12, 20), repository.birthdayRanges.last())
        val months = (state.months as LoadState.Content<List<BirthdayMonth>>).data
        assertEquals(listOf(2026 to Month.DECEMBER, 2027 to Month.MARCH, 2027 to Month.MAY), months.map { it.year to it.month })
        assertEquals(3, months.first().birthdays.size)
        runBlocking { viewModel.refresh() }
        assertEquals("birthdays 2026-12-21 2027-12-20", repository.refreshes.last())
    }

    private val opened = mutableListOf<UpcomingBirthday>()
    private val added = mutableListOf<String>()

    private fun test(
        uiState: UpcomingBirthdaysUiState,
        block: ComposeUiTest.() -> Unit,
    ) = runDesktopComposeUiTest(width = 360, height = 1000) {
        setContent {
            CalendarStates.Host {
                UpcomingBirthdaysContent(uiState, BirthdaysActions(onOpen = { opened += it }, onAdd = { added += it }))
            }
        }
        waitForIdle()
        block()
    }

    @Test
    fun eachRowSaysWhenAndOpensItsBirthday() =
        test(CalendarStates.upcomingBirthdays()) {
            listOf("birthdays-month-2026-12", "birthdays-month-2027-3", "birthdays-month-2027-5").forEach {
                onNode(hasTestTag(it)).assertExists()
            }
            onNode(hasText("Tomorrow")).assertExists()
            onNode(hasText("Turns 9 · Sat 26 Dec") and hasText("In 5 days")).assertExists()

            CalendarStates.birthdays.take(3).forEach { onNode(hasTestTag(birthdayTag(it))).performClick() }

            assertEquals(CalendarStates.birthdays.take(3), opened)
        }

    @Test
    fun anEditorFindsOneOrAddsTheNameTyped() =
        test(CalendarStates.upcomingBirthdays()) {
            onNodeWithContentDescription("Add birthday").performClick()
            onNode(hasSetTextAction()).performTextInput("Ola")
            waitFor(hasTestTag("birthdays-add-typed"))
            onNode(hasTestTag(birthdayTag(CalendarStates.birthdays[1]))).assertExists()
            onNode(hasTestTag(birthdayTag(CalendarStates.birthdays[0]))).assertDoesNotExist()
            onNode(hasTestTag("birthdays-add-typed")).performClick()
            waitForIdle()

            assertEquals(listOf("", "Ola"), added)
        }

    @Test
    fun withViewOnlyTheFieldOnlyFinds() =
        test(CalendarStates.upcomingBirthdays(CalendarFixture.viewer)) {
            onNodeWithContentDescription("Add birthday").assertDoesNotExist()
            onNode(hasSetTextAction()).performTextInput("Zosia")
            waitFor(hasText("No birthday matches"))
            onNode(hasTestTag("birthdays-add-typed")).assertDoesNotExist()
        }

    @Test
    fun withNoBirthdaysTheScreenSaysSo() =
        test(CalendarStates.upcomingBirthdays(shown = emptyList())) {
            onNode(hasText("No birthdays yet")).assertExists()
        }
}
