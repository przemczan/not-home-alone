package com.nothomealone.calendar

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.FakeCalendarRepository.ReminderWrite
import com.nothomealone.calendar.data.MyEventReminders
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.data.ReminderKind
import com.nothomealone.calendar.data.ReminderSource
import com.nothomealone.calendar.ui.event.EventSheet
import com.nothomealone.calendar.ui.event.EventViewModel
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.MapsLauncher
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.TimeZone
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals

/** The member's own reminders on the event sheet (design 10.6), on its view model over the fake repository. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class MyRemindersTest {
    @BeforeTest
    fun setMain() {
        // The view model's changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** Swimming's sheet over [repository], tall enough that nothing scrolls, with its reminders loaded. */
    private fun test(
        repository: FakeCalendarRepository = CalendarFixture.repository(),
        block: ComposeUiTest.(FakeCalendarRepository) -> Unit,
    ) = runDesktopComposeUiTest(width = 360, height = 2000) {
        val swimming = CalendarFixture.swimming
        val viewModel =
            EventViewModel(swimming.id, swimming.occurrence, repository, FakeMembersRepository(), flowOf(CalendarFixture.editor), NoMaps)
        setContent {
            NhaTheme {
                Box(modifier = Modifier.fillMaxSize()) {
                    EventSheet(
                        eventId = swimming.id,
                        occurrence = swimming.occurrence,
                        shownZone = TimeZone.of(CalendarFixture.FAMILY_ZONE),
                        navigator = NoNavigation,
                        onDismiss = {},
                        onEdit = {},
                        onOpenComments = {},
                        viewModel = viewModel,
                        itemActionRouter = fakeItemActionRouter(),
                    )
                }
            }
        }
        waitFor(hasText("My reminders"))
        waitForIdle()
        block(repository)
    }

    private fun chip(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Checkbox)

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.openChange() {
        onNode(hasTestTag("my-reminders-change")).performClick()
        waitFor(hasText("Change my reminders"))
        waitForIdle()
    }

    @Test
    fun theRowSaysWhatTheMemberGets() =
        test {
            onNode(hasText("Default: 1 hour before")).assertExists()
            onNode(hasText("My reminders")).assertExists()
        }

    @Test
    fun atMostThreeMayBeChosenAndSavingSetsThemForEveryRepeat() =
        test { repository ->
            openChange()
            // The editor starts from the default the member gets.
            onNode(chip("1 hour before")).assertIsOn()
            onNode(chip("10 minutes before")).performClick()
            onNode(chip("1 day before")).performClick()
            waitForIdle()

            // Three are chosen: the others can't be, those chosen can still be taken out.
            onNode(chip("5 minutes before")).assertIsNotEnabled()
            onNode(chip("1 week before")).assertIsNotEnabled()
            onNode(chip("10 minutes before")).assertIsEnabled()
            onNode(hasText("Applies to every repeat")).assertExists()

            onNode(hasTestTag("my-reminders-save")).performClick()
            waitUntil(timeoutMillis = 5_000) { repository.reminderWrites.isNotEmpty() }
            val chosen = listOf(ReminderChoice.Timed(60), ReminderChoice.Timed(10), ReminderChoice.Timed(1440))
            assertEquals(listOf(ReminderWrite("swimming", "2026-12-22T16:30", chosen)), repository.reminderWrites)
            waitFor(hasText("Your reminders: 1 hour before, 10 minutes before, 1 day before"))
        }

    @Test
    fun turnOffSavesNoneAndUseMyDefaultGoesBack() =
        test(
            CalendarFixture.repository().apply {
                val own = listOf(ReminderChoice.Timed(5))
                myRemindersState.value =
                    LoadState.Content(MyEventReminders(own, ReminderKind.Timed, ReminderSource.Own, own), FakeCalendarRepository.LOADED_AT)
            },
        ) { repository ->
            onNode(hasText("Your reminders: 5 minutes before")).assertExists()
            openChange()
            onNode(button("Turn off")).performClick()
            waitFor(hasText("Off"))
            assertEquals(listOf(ReminderWrite("swimming", "2026-12-22T16:30", emptyList())), repository.reminderWrites)

            openChange()
            // Off already: only the default is left to go back to.
            onNode(button("Turn off")).assertDoesNotExist()
            onNode(button("Use my default")).performClick()
            waitFor(hasText("Default: 1 hour before"))
            assertEquals(ReminderWrite("swimming", "2026-12-22T16:30", null), repository.reminderWrites.last())
        }

    @Test
    fun onTheDefaultOnlyTurnOffIsOffered() =
        test {
            openChange()
            onNode(button("Turn off")).assertExists()
            onNode(button("Use my default")).assertDoesNotExist()
        }

    private object NoMaps : MapsLauncher {
        override fun openPlace(place: String): Boolean = true
    }
}
