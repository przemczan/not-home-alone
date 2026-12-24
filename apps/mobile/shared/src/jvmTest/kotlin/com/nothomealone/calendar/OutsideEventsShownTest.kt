package com.nothomealone.calendar

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.ui.CalendarActions
import com.nothomealone.calendar.ui.CalendarContent
import com.nothomealone.calendar.view.CalendarView
import kotlin.test.Test

/** An outside calendar's events in the views name their calendar, not only by colour. */
@OptIn(ExperimentalTestApi::class)
class OutsideEventsShownTest {
    private fun shows(
        view: CalendarView,
        check: ComposeUiTest.() -> Unit,
    ) = runDesktopComposeUiTest(width = 360, height = 1400) {
        val state = CalendarStates.state(view, CalendarStates.today, items = CalendarStates.items + CalendarStates.outsideItems)
        setContent {
            CalendarStates.Host { CalendarContent(uiState = state, now = CalendarFixture.NOW, actions = CalendarActions()) }
        }
        waitForIdle()
        check()
    }

    @Test
    fun aRowNamesItsCalendarBesideTheIcon() =
        shows(CalendarView.Agenda) {
            onNode(
                hasText("School assembly") and hasText("School · Main hall") and hasContentDescription("Outside calendar"),
            ).assertExists()
        }

    @Test
    fun aBlockTooNarrowForWordsSaysItsCalendarToScreenReaders() =
        shows(CalendarView.Week) {
            onNode(hasContentDescription("Team call, Work, Outside calendar, 14:00–15:00")).assertExists()
        }
}
