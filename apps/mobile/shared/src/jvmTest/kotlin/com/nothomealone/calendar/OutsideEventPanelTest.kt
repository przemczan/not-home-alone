package com.nothomealone.calendar

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.data.CalendarItem
import com.nothomealone.calendar.data.outsideEvent
import com.nothomealone.calendar.ui.CalendarActions
import com.nothomealone.calendar.ui.CalendarContent
import com.nothomealone.calendar.ui.outside.OpenedOutsideEvent
import com.nothomealone.calendar.ui.outside.OutsideEventViewModel
import com.nothomealone.calendar.ui.outside.openedOutsideEventPanel
import com.nothomealone.calendar.view.CalendarView
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.calendar.view.todayRangeOf
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.MapsLauncher
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.waitFor
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals

/** The panel of School's Parents' evening, today at 17:00, over the calendar. */
internal class OutsideEventPanelHost(
    item: CalendarItem = outsideEvent(),
) {
    val repository =
        FakeCalendarRepository(items = listOf(item)).apply {
            outsideCalendarsState.value = LoadState.Content(CalendarStates.outsideCalendars, FakeCalendarRepository.LOADED_AT)
        }
    val openedPlaces = mutableListOf<String>()
    val openedCalendars = mutableListOf<String>()

    private val opened =
        OpenedOutsideEvent(
            ViewTarget.OutsideEvent("o1", "school", "2026-12-21T17:00", "Parents' evening"),
            todayRangeOf(CalendarStates.today, TimeZone.of(CalendarFixture.FAMILY_ZONE)),
        )

    private val maps =
        object : MapsLauncher {
            override fun openPlace(place: String): Boolean {
                openedPlaces += place
                return false
            }
        }

    @Composable
    fun Content() {
        val snackbar = rememberSnackbarHostState()
        CalendarContent(
            uiState = CalendarStates.state(CalendarView.Agenda, CalendarStates.today),
            now = CalendarFixture.NOW,
            actions = CalendarActions(),
            snackbar = snackbar,
            eventPanel = {
                openedOutsideEventPanel(
                    viewModel = remember { OutsideEventViewModel(opened, repository) },
                    shownZone = CalendarStates.zone,
                    snackbar = snackbar,
                    onOpenCalendar = { openedCalendars += it },
                    onClose = {},
                    maps = maps,
                    clock = CalendarFixture.clock,
                )
            },
        )
    }
}

/** An outside event's panel: all that is known of it, and nothing to change. */
@OptIn(ExperimentalTestApi::class)
class OutsideEventPanelTest {
    private fun over(
        host: OutsideEventPanelHost,
        check: ComposeUiTest.() -> Unit,
    ) = runDesktopComposeUiTest(width = 360, height = 780) {
        setContent { CalendarStates.Host { host.Content() } }
        waitForIdle()
        check()
    }

    @Test
    fun showsItsDetailsAndOffersNoChange() {
        val host = OutsideEventPanelHost()
        over(host) {
            onNodeWithText("Monday 21 December, 17:00–18:00").assertExists()
            onNodeWithText("Room 12").assertExists()
            onNodeWithText("Outside calendar · read-only").assertExists()
            listOf("Edit", "Comment", "Reminder", "chat").forEach {
                onNode(hasText(it, substring = true, ignoreCase = true)).assertDoesNotExist()
                onNode(hasContentDescription(it, substring = true, ignoreCase = true)).assertDoesNotExist()
            }
            onNodeWithText("School").performClick()
            assertEquals(listOf("school"), host.openedCalendars)
            onNodeWithText("Hall").performClick()
            waitForIdle()
            assertEquals(listOf("Hall"), host.openedPlaces)
        }
    }

    @Test
    fun staysOpenThroughARefreshOfItsCalendarAndSaysWhenItIsGone() {
        val host = OutsideEventPanelHost(outsideEvent(id = "o2-after-a-refresh"))
        over(host) {
            onNodeWithText("Room 12").assertExists()
            host.repository.itemsState.value = LoadState.Content(emptyList(), FakeCalendarRepository.LOADED_AT)
            waitFor(hasText("This event isn't in its calendar any more"))
        }
    }
}
