package com.nothomealone.calendar

import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.datastore.preferences.core.edit
import com.nothomealone.auth.Family
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.calendar.ui.CalendarUiState
import com.nothomealone.calendar.ui.CalendarViewModel
import com.nothomealone.calendar.view.CalendarView
import com.nothomealone.calendar.view.FamilyTimeChoice
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import okio.Path.Companion.toOkioPath
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue

/** The calendar's root: the choices kept on the phone, stepping, the filter's dot, loading and family time. */
@OptIn(ExperimentalCoroutinesApi::class)
class CalendarViewModelTest {
    private val directory = Files.createTempDirectory("calendar-view-model-test")
    private val storeScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val store =
        PreferenceDataStoreFactory.createWithPath(scope = storeScope) {
            directory.resolve("device_preferences.preferences_pb").toOkioPath()
        }
    private val preferences = DevicePreferences(store)
    private val familyTime = FamilyTimeChoice()
    private val repository = FakeCalendarRepository(CalendarStates.items)

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        // DataStore runs its writes in order, so this empty one returns once every write a test queued is on disk;
        // deleting the folder under one still running fails it on the Main dispatcher, inside the next test.
        runBlocking { store.edit { } }
        Dispatchers.resetMain()
        storeScope.cancel()
        directory.toFile().deleteRecursively()
    }

    private fun viewModel(
        session: SessionState = SessionState.Starting,
        deviceZone: TimeZone = WARSAW,
    ) = CalendarViewModel(
        repository = repository,
        membersRepository = FakeMembersRepository(),
        session = MutableStateFlow(session),
        permissions = flowOf(CalendarFixture.editor),
        preferences = preferences,
        familyTime = familyTime,
        clock = CalendarFixture.clock,
        deviceZone = deviceZone,
        offlineState = OfflineState(JvmNetworkMonitor()),
    )

    private fun CalendarViewModel.awaitState(test: (CalendarUiState) -> Boolean): CalendarUiState =
        runBlocking { withTimeout(5_000) { uiState.first(test) } }

    private fun awaitRangeAskedFrom(from: LocalDate) =
        runBlocking {
            withTimeout(5_000) {
                while (repository.ranges.lastOrNull()?.from != from) delay(10)
            }
        }

    @Test
    fun theViewTheDayAndTheFilterAreKeptOnThePhone() {
        val first = viewModel()
        first.awaitState { it.date == TODAY }
        first.onViewChange(CalendarView.Week)
        first.awaitState { it.view == CalendarView.Week }
        first.onDatePick(LocalDate(2026, 12, 9))
        first.onToggleMember("m2")
        first.onTakingPartChange(true)
        first.awaitState { it.takingPart && !it.filter.showsAll && it.date == LocalDate(2026, 12, 9) }

        val again = viewModel().awaitState { it.view == CalendarView.Week }

        assertEquals(LocalDate(2026, 12, 9), again.date)
        assertEquals(listOf("m2"), again.filter.picked)
        assertTrue(again.takingPart)
    }

    @Test
    fun theArrowsStepByTheViewAndTodayComesBack() {
        val viewModel = viewModel()
        viewModel.onViewChange(CalendarView.Week)
        viewModel.awaitState { it.view == CalendarView.Week && it.date == TODAY }

        viewModel.onStep(-1)
        viewModel.awaitState { it.date == LocalDate(2026, 12, 14) }
        viewModel.onViewChange(CalendarView.Month)
        viewModel.awaitState { it.view == CalendarView.Month }
        viewModel.onStep(1)
        val stepped = viewModel.awaitState { it.date == LocalDate(2027, 1, 14) }
        // Months start on the Monday on or before the 1st and end on the Sunday on or after the last day.
        assertEquals(LocalDate(2026, 12, 28), stepped.range.from)
        assertEquals(LocalDate(2027, 1, 31), stepped.range.to)

        viewModel.onToday()
        viewModel.awaitState { it.date == TODAY }
    }

    @Test
    fun thePeopleActionShowsItsDotWhileAFilterIsOn() {
        val viewModel = viewModel()
        assertFalse(viewModel.awaitState { it.date == TODAY }.filterOn)

        viewModel.onToggleMember("m3")
        assertTrue(viewModel.awaitState { !it.filter.showsAll }.filterOn)
        viewModel.onShowAll()
        viewModel.awaitState { it.filter.showsAll }
        viewModel.onTakingPartChange(true)
        assertTrue(viewModel.awaitState { it.takingPart }.filterOn)
        viewModel.onShowAll()

        assertFalse(viewModel.awaitState { it.filter.showsAll && !it.takingPart }.filterOn)
    }

    @Test
    fun theLastRangesEventsStayWhileTheNextOneLoads() {
        val viewModel = viewModel()
        viewModel.awaitState { it.events is LoadState.Content }
        repository.itemsState.value = LoadState.Loading

        // Two weeks on is another month, which the agenda loads whole.
        viewModel.onStep(2)
        val next = viewModel.awaitState { it.date == LocalDate(2027, 1, 4) }

        assertIs<LoadState.Content<*>>(next.events)
        // They say nothing of the days now shown, so the screen doesn't call those free.
        assertTrue(next.daysLoading)
        // The state shows the new day just before the next range is asked for.
        awaitRangeAskedFrom(LocalDate(2026, 12, 28))
    }

    @Test
    fun showFamilyTimeLoadsAndShowsTheFamilysZone() {
        val signedIn =
            SessionState.SignedIn(
                server = checkNotNull(ServerAddress.fromSaved("home.example")),
                member = SignedInMember(id = "m1", displayName = "Anna", isAdmin = false),
                family = Family(name = "Nowakowie", timeZone = CalendarFixture.FAMILY_ZONE),
            )
        val viewModel = viewModel(signedIn, deviceZone = LONDON)
        val phoneTime = viewModel.awaitState { it.zone.differs }
        assertEquals(LONDON, phoneTime.zone.shown)
        assertEquals(LONDON.id, repository.ranges.last().timeZone)

        viewModel.onFamilyTimeChange(true)

        assertEquals(WARSAW, viewModel.awaitState { it.zone.familyTime }.zone.shown)
        assertEquals(WARSAW.id, repository.ranges.last().timeZone)
        // Kept while the app runs: the calendar a link or Today's card opens shows family time too.
        assertEquals(WARSAW, viewModel(signedIn, deviceZone = LONDON).awaitState { it.zone.differs }.zone.shown)
    }

    @Test
    fun twoQuickTicksBothCount() {
        val viewModel = viewModel()
        viewModel.awaitState { it.date == TODAY }

        // The second tick comes before the first one is read back.
        viewModel.onToggleMember("m2")
        viewModel.onToggleMember("m3")

        assertEquals(listOf("m2", "m3"), viewModel.awaitState { it.filter.picked.size == 2 }.filter.picked)
    }

    @Test
    fun twoQuickStepsBothCount() {
        val viewModel = viewModel()
        viewModel.onViewChange(CalendarView.Day)
        viewModel.awaitState { it.view == CalendarView.Day && it.date == TODAY }

        viewModel.onStep(1)
        viewModel.onStep(1)

        viewModel.awaitState { it.date == LocalDate(2026, 12, 23) }
    }

    private companion object {
        /** Monday 21 December 2026, as the fixture's clock has it in Warsaw. */
        val TODAY = LocalDate(2026, 12, 21)
        val WARSAW: TimeZone = TimeZone.of(CalendarFixture.FAMILY_ZONE)
        val LONDON: TimeZone = TimeZone.of("Europe/London")
    }
}
