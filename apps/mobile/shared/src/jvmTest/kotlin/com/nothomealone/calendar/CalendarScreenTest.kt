package com.nothomealone.calendar

import androidx.compose.runtime.getValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.compose.ui.unit.dp
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.auth.SessionState
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.ui.CalendarActions
import com.nothomealone.calendar.ui.CalendarContent
import com.nothomealone.calendar.ui.CalendarViewModel
import com.nothomealone.calendar.ui.newEventStartOn
import com.nothomealone.calendar.view.CalendarView
import com.nothomealone.calendar.view.FamilyTimeChoice
import com.nothomealone.calendar.view.NewEventStart
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.waitFor
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import okio.Path.Companion.toOkioPath
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The calendar's root (designs 10.1 to 10.5): who may start an event, and the filter sheet over the view model. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class CalendarScreenTest {
    private val directory = Files.createTempDirectory("calendar-screen-test")
    private val storeScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val newEvents = mutableListOf<NewEventStart?>()

    @BeforeTest
    fun setMain() {
        // The view model's changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
        storeScope.cancel()
        directory.toFile().deleteRecursively()
    }

    /** The Day view of Saturday 26 December, as a member with [permissions], tapping 13:00. */
    private fun tapAnEmptyHour(permissions: CalendarPermissions) =
        runDesktopComposeUiTest(width = 360, height = 780) {
            setContent {
                CalendarStates.Host {
                    CalendarContent(
                        uiState = CalendarStates.state(CalendarView.Day, permissions = permissions),
                        now = CalendarFixture.NOW,
                        actions = CalendarActions(onNewEvent = { newEvents += it }),
                    )
                }
            }
            waitFor(hasTestTag("calendar-time-grid"))
            // The Day opens at its first item's hour, Ballet at 09:30: 13:00 is four hours down, clear of the blocks.
            onNode(hasTestTag("calendar-time-grid")).performTouchInput {
                click(Offset(width * 0.75f, (10.dp + 48.dp * 4 + 24.dp).toPx()))
            }
            waitForIdle()
            assertEquals(permissions.mayEdit, onAllNodes(hasTestTag("calendar-fab")).fetchSemanticsNodes().isNotEmpty())
        }

    @Test
    fun withEditAnEmptyHourStartsANewEventThere() {
        tapAnEmptyHour(CalendarFixture.editor)

        assertEquals(listOf<NewEventStart?>(NewEventStart(LocalDateTime(2026, 12, 26, 13, 0))), newEvents)
    }

    @Test
    fun withViewOnlyThereIsNoNewEventAndAnEmptyHourStartsNothing() {
        tapAnEmptyHour(CalendarFixture.viewer)

        assertTrue(newEvents.isEmpty())
    }

    @Test
    fun newEventStartsOnThePickedDayAtTheNextWholeHourOrJustThenToday() {
        val start = newEventStartOn(CalendarStates.saturday, CalendarStates.today, CalendarFixture.NOW, CalendarStates.zone)
        assertEquals(NewEventStart(LocalDateTime(2026, 12, 26, 13, 0)), start)
        assertNull(newEventStartOn(CalendarStates.today, CalendarStates.today, CalendarFixture.NOW, CalendarStates.zone))
    }

    @Test
    fun theFilterSheetTicksMembersShowsAllAndTakesPartThroughTheViewModel() =
        runDesktopComposeUiTest(width = 360, height = 1400) {
            val preferences =
                DevicePreferences(
                    PreferenceDataStoreFactory.createWithPath(scope = storeScope) {
                        directory.resolve("device_preferences.preferences_pb").toOkioPath()
                    },
                )
            val viewModel =
                CalendarViewModel(
                    repository = FakeCalendarRepository(CalendarStates.items),
                    membersRepository = FakeMembersRepository(),
                    session = MutableStateFlow(SessionState.Starting),
                    permissions = flowOf(CalendarFixture.editor),
                    preferences = preferences,
                    familyTime = FamilyTimeChoice(),
                    clock = CalendarFixture.clock,
                    deviceZone = CalendarStates.zone,
                )
            setContent {
                CalendarStates.Host {
                    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
                    CalendarContent(
                        uiState = uiState,
                        now = CalendarFixture.NOW,
                        actions =
                            CalendarActions(
                                onToggleMember = viewModel::onToggleMember,
                                onShowAll = viewModel::onShowAll,
                                onTakingPartChange = viewModel::onTakingPartChange,
                            ),
                    )
                }
            }
            waitUntil(timeoutMillis = 5_000) { viewModel.uiState.value.today == LocalDate(2026, 12, 21) }
            assertTrue(onAllNodes(hasTestTag("calendar-filter-dot")).fetchSemanticsNodes().isEmpty())

            onNode(hasTestTag("calendar-filter")).performClick()
            waitFor(hasTestTag("calendar-filter-member-m3"))
            onNode(hasTestTag("calendar-filter-member-m3")).performClick()
            waitUntil(timeoutMillis = 5_000) { viewModel.uiState.value.filter.picked == listOf("m3") }
            waitFor(hasTestTag("calendar-filter-dot"))

            onNode(hasTestTag("calendar-filter-taking-part")).assertIsOff().performClick()
            waitUntil(timeoutMillis = 5_000) { viewModel.uiState.value.takingPart }
            onNode(hasTestTag("calendar-filter-taking-part")).assertIsOn()

            onNode(hasTestTag("calendar-filter-show-all")).performClick()
            waitUntil(timeoutMillis = 5_000) { !viewModel.uiState.value.filterOn }
            waitUntil(timeoutMillis = 5_000) { onAllNodes(hasTestTag("calendar-filter-dot")).fetchSemanticsNodes().isEmpty() }
            onNode(hasTestTag("calendar-filter-taking-part")).assertIsOff()
        }
}
