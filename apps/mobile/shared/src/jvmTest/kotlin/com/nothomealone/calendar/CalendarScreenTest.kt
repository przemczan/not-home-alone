package com.nothomealone.calendar

import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeUp
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.compose.ui.unit.dp
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.auth.SessionState
import com.nothomealone.calendar.data.CalendarItem
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.FoundEvents
import com.nothomealone.calendar.ui.CalendarActions
import com.nothomealone.calendar.ui.CalendarContent
import com.nothomealone.calendar.ui.CalendarViewModel
import com.nothomealone.calendar.ui.SearchState
import com.nothomealone.calendar.ui.newEventStartOn
import com.nothomealone.calendar.view.CalendarView
import com.nothomealone.calendar.view.FamilyTimeChoice
import com.nothomealone.calendar.view.NewEventStart
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.components.rememberFindText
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

/** The calendar's root: who may start an event, its options, its dates' handle and what its field finds and adds. */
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

    /** The Day view of Saturday 26 December, as a member with [permissions], tapping 12:00. */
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
            // The Day opens at its first item's hour, Ballet at 09:30: 12:00 is three hours down, clear of the blocks.
            onNode(hasTestTag("calendar-time-grid")).performTouchInput {
                click(Offset(width * 0.75f, (12.dp + 60.dp * 3 + 30.dp).toPx()))
            }
            waitForIdle()
            assertEquals(permissions.mayEdit, onAllNodes(hasContentDescription("New event")).fetchSemanticsNodes().isNotEmpty())
        }

    @Test
    fun withEditAnEmptyHourStartsANewEventThere() {
        tapAnEmptyHour(CalendarFixture.editor)

        assertEquals(listOf<NewEventStart?>(NewEventStart(LocalDateTime(2026, 12, 26, 12, 0))), newEvents)
    }

    @Test
    fun withViewOnlyThereIsNoNewEventAndAnEmptyHourStartsNothing() {
        tapAnEmptyHour(CalendarFixture.viewer)

        assertTrue(newEvents.isEmpty())
    }

    @Test
    fun offlineTheDockSaysAddingWaitsAndKeepsTheOptions() =
        runDesktopComposeUiTest(width = 360, height = 780) {
            setContent {
                CalendarStates.Host {
                    CalendarContent(
                        uiState = CalendarStates.state(CalendarView.Agenda).copy(offline = true),
                        now = CalendarFixture.NOW,
                        actions = CalendarActions(),
                    )
                }
            }
            waitFor(hasContentDescription("New event"))
            onNodeWithContentDescription("New event").assertIsNotEnabled()
            onNodeWithText("Add when you're online", useUnmergedTree = true).assertExists()
            onNodeWithContentDescription("More options").assertIsEnabled()
        }

    @Test
    fun newEventStartsOnThePickedDayAtTheNextWholeHourOrJustThenToday() {
        val start = newEventStartOn(CalendarStates.saturday, CalendarStates.today, CalendarFixture.NOW, CalendarStates.zone)
        assertEquals(NewEventStart(LocalDateTime(2026, 12, 26, 13, 0)), start)
        assertNull(newEventStartOn(CalendarStates.today, CalendarStates.today, CalendarFixture.NOW, CalendarStates.zone))
    }

    /** The calendar over a view model of its own, whose choices stay on the test's phone. */
    private fun withViewModel(
        repository: FakeCalendarRepository = FakeCalendarRepository(CalendarStates.items),
        test: ComposeUiTest.(CalendarViewModel) -> Unit,
    ) = runDesktopComposeUiTest(width = 360, height = 1000) {
        val viewModel =
            CalendarViewModel(
                repository = repository,
                membersRepository = FakeMembersRepository(),
                session = MutableStateFlow(SessionState.Starting),
                permissions = flowOf(CalendarFixture.editor),
                preferences =
                    DevicePreferences(
                        PreferenceDataStoreFactory.createWithPath(scope = storeScope) {
                            directory.resolve("device_preferences.preferences_pb").toOkioPath()
                        },
                    ),
                familyTime = FamilyTimeChoice(),
                clock = CalendarFixture.clock,
                deviceZone = CalendarStates.zone,
                offlineState = OfflineState(JvmNetworkMonitor()),
            )
        setContent {
            CalendarStates.Host {
                val uiState by viewModel.uiState.collectAsStateWithLifecycle()
                val find = rememberFindText()
                LaunchedEffect(find) { snapshotFlow { find.text }.collect(viewModel::onFind) }
                CalendarContent(
                    uiState = uiState,
                    now = CalendarFixture.NOW,
                    find = find,
                    found = { viewModel.found.collectAsStateWithLifecycle().value },
                    options = { viewModel.options.collectAsStateWithLifecycle().value },
                    actions =
                        CalendarActions(
                            onViewChange = viewModel::onViewChange,
                            onDatePick = viewModel::onDatePick,
                            onStep = viewModel::onStep,
                            onToggleMember = viewModel::onToggleMember,
                            onShowAll = viewModel::onShowAll,
                            onTakingPartChange = viewModel::onTakingPartChange,
                            onAdd = viewModel::onAdd,
                        ),
                )
            }
        }
        waitUntil(timeoutMillis = 5_000) { viewModel.uiState.value.today == LocalDate(2026, 12, 21) }
        waitForIdle()
        test(viewModel)
    }

    @Test
    fun theOptionsPickWhoseEventsShowAndAChipTakesTheFilterOff() =
        withViewModel { viewModel ->
            onNodeWithContentDescription("More options").performClick()
            waitFor(hasTestTag("calendar-filter-member-m3"))
            onNode(hasTestTag("calendar-filter-member-m3")).performClick()
            waitUntil(timeoutMillis = 5_000) { viewModel.uiState.value.filter.picked == listOf("m3") }
            onNode(hasTestTag("calendar-filter-mine")).assertIsOff().performClick()
            waitUntil(timeoutMillis = 5_000) { viewModel.uiState.value.takingPart }
            onNode(hasTestTag("calendar-filter-everyone")).assertIsOff().performClick()
            waitUntil(timeoutMillis = 5_000) { !viewModel.uiState.value.filterOn }

            viewModel.onToggleMember("m3")
            onNodeWithContentDescription("Close").performClick()
            waitFor(hasContentDescription("Remove the filter Jan", substring = true))
            onNode(hasContentDescription("Remove the filter Jan", substring = true)).performClick()
            waitUntil(timeoutMillis = 5_000) { !viewModel.uiState.value.filterOn }
        }

    @Test
    fun theHandleOpensTheMonthAndADayPickedThereShowsItsEvents() =
        withViewModel { viewModel ->
            onNode(hasTestTag("calendar-dates-handle")).performClick()
            waitUntil(timeoutMillis = 5_000) { viewModel.uiState.value.view == CalendarView.Month }
            waitFor(hasTestTag("date-2026-12-04"))
            onNode(hasTestTag("date-2026-12-04")).performClick()
            waitFor(hasTestTag("calendar-event-event/book-club/-"))

            onNode(hasTestTag("calendar-dates-handle")).performClick()
            waitUntil(timeoutMillis = 5_000) { viewModel.uiState.value.view == CalendarView.Agenda }
        }

    private fun ComposeUiTest.act(
        node: SemanticsMatcher,
        label: String,
    ) {
        val action = onNode(node).fetchSemanticsNode().config[SemanticsActions.CustomActions].single { it.label == label }
        runOnUiThread { action.action() }
    }

    @Test
    fun aScreenReaderStepsWithTheHandlesActionsAndTheWeeksDates() =
        withViewModel { viewModel ->
            act(hasTestTag("calendar-dates-handle"), "Next week")
            waitUntil(timeoutMillis = 5_000) { viewModel.uiState.value.date == LocalDate(2026, 12, 28) }

            viewModel.onViewChange(CalendarView.Week)
            waitFor(hasContentDescription("28 Dec – 3 Jan"))
            act(hasContentDescription("28 Dec – 3 Jan"), "Previous week")
            waitUntil(timeoutMillis = 5_000) { viewModel.uiState.value.date == LocalDate(2026, 12, 21) }
        }

    @Test
    fun theOptionsGoToAnyDate() =
        withViewModel { viewModel ->
            onNodeWithContentDescription("More options").performClick()
            waitFor(hasText("Go to a date"))
            onNodeWithText("Go to a date").performScrollTo().performClick()
            waitFor(hasTestTag("date-set"))
            onNodeWithContentDescription("Later month").performClick()
            waitFor(hasTestTag("date-2027-01-13"))
            onNode(hasTestTag("date-2027-01-13")).performClick()
            onNode(hasTestTag("date-set")).performClick()

            waitUntil(timeoutMillis = 5_000) { viewModel.uiState.value.date == LocalDate(2027, 1, 13) }
        }

    @Test
    fun thePickedDateFollowsTheAgendaAsItScrolls() =
        withViewModel { viewModel ->
            waitFor(hasTestTag("calendar-agenda"))
            onNode(hasTestTag("calendar-agenda")).performTouchInput { swipeUp(startY = height * 0.6f, endY = height * 0.2f) }
            waitUntil(timeoutMillis = 5_000) { viewModel.uiState.value.date > LocalDate(2026, 12, 21) }
            waitForIdle()

            onNode(hasTestTag("date-${viewModel.uiState.value.date}")).assertIsSelected()
            // The list stayed where the member left it: the day scrolled away didn't come back.
            onNodeWithText("Today ·", substring = true).assertDoesNotExist()
        }

    @Test
    fun theFieldFindsWhatThePhoneAndTheServerHoldAndAddsWhatWasTyped() {
        val repository = FakeCalendarRepository(CalendarStates.items)
        val older = CalendarStates.items.filterIsInstance<CalendarItem.Occurrence>().first { it.eventId == "gym" }
        repository.found = FoundEvents(listOf(older.copy(eventId = "swim-camp", title = "Swimming camp")), total = 1)
        withViewModel(repository) { viewModel ->
            onNode(hasSetTextAction()).performTextInput("Swim")
            waitFor(hasTestTag("calendar-found-event/swimming/-"))
            waitFor(hasTestTag("calendar-found-event/swim-camp/-"))
            assertEquals(listOf("Swim"), repository.searches)

            onNode(hasTestTag("calendar-add-typed")).performClick()
            waitUntil(timeoutMillis = 5_000) { repository.created.isNotEmpty() }
            val made = repository.created.single()
            assertEquals(Triple("Swim", "2026-12-21", true), Triple(made.title, made.start, made.allDay))
            waitUntil(timeoutMillis = 5_000) {
                viewModel.found.value.text
                    .isEmpty()
            }
        }
    }

    @Test
    fun aFailedSearchKeepsThePhonesMatches() {
        val repository = FakeCalendarRepository(CalendarStates.items)
        repository.failure = IllegalStateException("offline")
        withViewModel(repository) { viewModel ->
            onNode(hasSetTextAction()).performTextInput("Swim")
            waitUntil(timeoutMillis = 5_000) { viewModel.found.value.server == SearchState.Failed }
            onNode(hasTestTag("calendar-found-event/swimming/-")).assertExists()
        }
    }
}
