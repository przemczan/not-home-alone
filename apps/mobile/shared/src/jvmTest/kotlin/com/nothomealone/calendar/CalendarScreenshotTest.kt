package com.nothomealone.calendar

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.ui.CalendarActions
import com.nothomealone.calendar.ui.CalendarContent
import com.nothomealone.calendar.ui.CalendarUiState
import com.nothomealone.calendar.ui.birthdays.UpcomingBirthdaysContent
import com.nothomealone.calendar.ui.feed.CalendarFeedActions
import com.nothomealone.calendar.ui.feed.CalendarFeedContent
import com.nothomealone.calendar.ui.feed.CalendarFeedUiState
import com.nothomealone.calendar.ui.today.CalendarTodayCardContent
import com.nothomealone.calendar.view.CalendarView
import com.nothomealone.calendar.view.MemberFilter
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The calendar's root (designs 10.1 to 10.5), Upcoming birthdays, the phone calendar link with no link, an active one
 * and the sheet of one just made, and the calendar's card on Today (3.1) in light
 * and dark, on a 360 × 780 dp phone, as `screenshots/screens/<design number>-<name>-<light|dark>.png`, with
 * [CalendarStates]' December at a fixed now.
 */
@OptIn(ExperimentalTestApi::class)
class CalendarScreenshotTest {
    private fun scene(
        uiState: CalendarUiState,
        filterOpen: Boolean = false,
    ): @Composable () -> Unit =
        {
            CalendarContent(
                uiState = uiState,
                now = CalendarFixture.NOW,
                actions = CalendarActions(),
                filterSheet = rememberBottomSheetState(if (filterOpen) BottomSheetValue.Expanded else BottomSheetValue.Hidden),
            )
        }

    private fun feedScene(uiState: CalendarFeedUiState): @Composable () -> Unit =
        {
            CalendarFeedContent(
                uiState = uiState,
                actions = CalendarFeedActions(),
                snackbar = rememberSnackbarHostState(),
                timeZone = CalendarStates.zone,
            )
        }

    private val scenes: Map<String, @Composable () -> Unit> =
        mapOf(
            "10.1-month" to scene(CalendarStates.state(CalendarView.Month)),
            "10.2-week" to scene(CalendarStates.state(CalendarView.Week, date = CalendarStates.today)),
            "10.3-day" to scene(CalendarStates.state(CalendarView.Day)),
            "10.4-list" to scene(CalendarStates.state(CalendarView.List)),
            "10.5-filter" to
                scene(CalendarStates.state(CalendarView.Month, filter = MemberFilter(listOf("m1", "m2", "m4"))), filterOpen = true),
            "10.4-upcoming-birthdays" to {
                UpcomingBirthdaysContent(
                    uiState = CalendarStates.upcomingBirthdays(),
                    onBack = {},
                    onOpen = {},
                    onAdd = {},
                    onRefresh = {},
                )
            },
            "10.4-phone-calendar" to feedScene(CalendarStates.feed(link = null)),
            "10.4-phone-calendar-active" to feedScene(CalendarStates.feed()),
            "10.4-phone-calendar-made-link" to feedScene(CalendarStates.feed(made = true)),
            "3.1-calendar-card" to {
                Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background).padding(NhaSpacing.space4)) {
                    CalendarTodayCardContent(
                        uiState = CalendarStates.todayCard(),
                        onOpenCalendar = {},
                        onOpenEvent = {},
                        onOpenBirthday = {},
                        onShowAllBirthdays = {},
                        onRetry = {},
                    )
                }
            },
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { CalendarStates.Host(mode) { scene() } }
                        waitForIdle()
                        // A sheet is a popup, a root of its own over the screen's: the last root shows both.
                        onAllNodes(isRoot()).onLast().captureRoboImage(path)
                    }
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
