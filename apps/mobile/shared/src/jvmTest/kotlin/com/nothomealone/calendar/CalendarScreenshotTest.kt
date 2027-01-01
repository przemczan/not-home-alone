package com.nothomealone.calendar

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.ui.CalendarActions
import com.nothomealone.calendar.ui.CalendarContent
import com.nothomealone.calendar.ui.CalendarOptions
import com.nothomealone.calendar.ui.CalendarUiState
import com.nothomealone.calendar.ui.EventsFound
import com.nothomealone.calendar.ui.birthdays.BirthdaysActions
import com.nothomealone.calendar.ui.birthdays.UpcomingBirthdaysContent
import com.nothomealone.calendar.ui.feed.CalendarFeedActions
import com.nothomealone.calendar.ui.feed.CalendarFeedContent
import com.nothomealone.calendar.ui.feed.CalendarFeedUiState
import com.nothomealone.calendar.ui.reminders.CalendarReminderSettingsActions
import com.nothomealone.calendar.ui.reminders.CalendarRemindersContent
import com.nothomealone.calendar.view.CalendarView
import com.nothomealone.calendar.view.MemberFilter
import com.nothomealone.data.cache.LoadState
import com.nothomealone.shell.mainTabs
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The calendar's root with its options, what its field finds and its states, Upcoming birthdays, the phone calendar link with no link, an active one
 * and the panel of one just made, and the default reminders, in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`, with [CalendarStates]' December at a fixed now.
 */
@OptIn(ExperimentalTestApi::class)
class CalendarScreenshotTest {
    private val agenda = CalendarStates.state(CalendarView.Agenda)

    private fun scene(uiState: CalendarUiState): @Composable () -> Unit =
        {
            CalendarContent(
                uiState = uiState,
                now = CalendarFixture.NOW,
                actions = CalendarActions(),
                found = { EventsFound("bir", foundEvents) },
                options = {
                    CalendarOptions(
                        CalendarStates.birthdays.first(),
                        FakeCalendarRepository.DEFAULT_SETTINGS,
                        phoneCalendar = true,
                        outsideCalendars = 6,
                    )
                },
            )
        }

    private fun withOutside(
        view: CalendarView,
        date: LocalDate,
    ): CalendarUiState = CalendarStates.state(view, date, items = CalendarStates.items + CalendarStates.outsideItems)

    private val polishWeek =
        CalendarStates.state(CalendarView.Week, date = CalendarStates.today, items = CalendarStates.withPolishTitles)

    /** What "bir" finds in December. */
    private val foundEvents =
        (CalendarStates.state(CalendarView.Month).events as LoadState.Content)
            .data
            .filter { "birthday" in it.title }

    private fun feedScene(uiState: CalendarFeedUiState): @Composable () -> Unit =
        {
            CalendarFeedContent(
                uiState = uiState,
                actions = CalendarFeedActions(),
                snackbar = rememberSnackbarHostState(),
                timeZone = CalendarStates.zone,
                now = CalendarFixture.NOW,
            )
        }

    private val scenes: Map<String, @Composable () -> Unit> =
        mapOf(
            "10.1-month" to scene(CalendarStates.state(CalendarView.Month)),
            "10.2-week" to scene(CalendarStates.state(CalendarView.Week, date = CalendarStates.today)),
            "10.2-week-polish-titles" to scene(polishWeek),
            "10.2-week-polish-titles-text-200" to { WithFontScale(2f) { scene(polishWeek)() } },
            "10.3-day" to scene(CalendarStates.state(CalendarView.Day)),
            "10.4-agenda" to scene(agenda),
            "10.4-agenda-empty" to scene(agenda.copy(events = LoadState.Content(emptyList(), FakeCalendarRepository.LOADED_AT))),
            "10.4-agenda-loading" to scene(agenda.copy(events = LoadState.Loading)),
            "10.4-agenda-offline" to scene(agenda.copy(offline = true)),
            "10.4-agenda-error" to scene(agenda.copy(events = LoadState.Error(IllegalStateException("no answer")))),
            "10.6-outside-agenda" to scene(withOutside(CalendarView.Agenda, CalendarStates.today)),
            "10.6-outside-day" to scene(withOutside(CalendarView.Day, CalendarStates.saturday)),
            "10.6-outside-week" to scene(withOutside(CalendarView.Week, CalendarStates.today)),
            "10.6-outside-event" to { remember { OutsideEventPanelHost() }.Content() },
            "10.6-outside-calendars" to { OutsideCalendarsScene() },
            "10.6-outside-calendar-form" to { OutsideCalendarsScene(newForm = true) },
            "10.5-options" to scene(agenda),
            "10.5-find" to scene(agenda),
            "10.4-agenda-filtered" to
                scene(CalendarStates.state(CalendarView.Agenda, filter = MemberFilter(listOf("m1", "m2", "m4")))),
            "10.4-upcoming-birthdays" to { UpcomingBirthdaysContent(CalendarStates.upcomingBirthdays(), BirthdaysActions()) },
            "10.4-upcoming-birthdays-options" to
                { UpcomingBirthdaysContent(CalendarStates.upcomingBirthdays(), BirthdaysActions()) },
            "10.4-upcoming-birthdays-none" to
                { UpcomingBirthdaysContent(CalendarStates.upcomingBirthdays(shown = emptyList()), BirthdaysActions()) },
            "10.4-reminders" to
                {
                    CalendarRemindersContent(
                        settings = LoadState.Content(FakeCalendarRepository.DEFAULT_SETTINGS, FakeCalendarRepository.LOADED_AT),
                        actions = CalendarReminderSettingsActions(),
                    )
                },
            "10.4-phone-calendar" to feedScene(CalendarStates.feed(link = null)),
            "10.4-phone-calendar-active" to feedScene(CalendarStates.feed()),
            "10.4-phone-calendar-made-link" to feedScene(CalendarStates.feed(made = true)),
        )

    /** What opens a scene's panel. */
    private val acts: Map<String, ComposeUiTest.() -> Unit> =
        mapOf(
            // The spinner comes late.
            "10.4-agenda-loading" to { mainClock.advanceTimeBy(400) },
            "10.5-options" to { onNodeWithContentDescription("More options").performClick() },
            "10.5-find" to { onNode(hasSetTextAction()).performTextInput("bir") },
            "10.4-upcoming-birthdays-options" to { onNodeWithContentDescription("More options").performClick() },
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { CalendarStates.Host(mode, mainTabs(selected = "Calendar")) { scene() } }
                        waitForIdle()
                        acts[key]?.invoke(this)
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
