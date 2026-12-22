package com.nothomealone.calendar

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.FakeCalendarRepository.ReminderWrite
import com.nothomealone.calendar.data.MyEventReminders
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.data.ReminderKind
import com.nothomealone.calendar.data.ReminderSource
import com.nothomealone.data.cache.LoadState
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals

/** The member's own reminders on an event's panel (design 10.6), on its view model over the fake repository. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class MyRemindersTest {
    @BeforeTest
    fun setMain() {
        // The view models' changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** Swimming's reminders open over [repository], the member's default for others' events being 1 hour before. */
    private fun test(
        repository: FakeCalendarRepository = CalendarFixture.repository(),
        block: ComposeUiTest.(FakeCalendarRepository) -> Unit,
    ) = runDesktopComposeUiTest(width = 360, height = 1000) {
        show(EventPanelHost(repository = repository))
        onNode(hasTestTag("event-reminders")).performClick()
        waitFor(hasText("Save my reminders"))
        waitForIdle()
        block(repository)
    }

    private fun repositoryWithOwn(vararg own: ReminderChoice) =
        CalendarFixture.repository().apply {
            myRemindersState.value =
                LoadState.Content(
                    MyEventReminders(own.toList(), ReminderKind.Timed, ReminderSource.Own, own.toList()),
                    FakeCalendarRepository.LOADED_AT,
                )
        }

    @Test
    fun atMostThreeMayBeChosenAndSavingSetsThemForEveryRepeat() =
        test { repository ->
            // It starts from the default the member gets.
            onNodeWithText("1 hour before").assertIsSelected()
            onNodeWithText("Another time").performClick()
            waitFor(hasText("5 minutes before"))
            onNodeWithText("5 minutes before").performClick()
            onNodeWithText("1 day before").performClick()
            waitFor(hasText("Only for you · 3 of 3 picked"))

            // Three are chosen: the others can't be, those chosen can still be taken out.
            onNodeWithText("10 minutes before").assertIsNotEnabled()
            onNodeWithText("5 minutes before").assertIsEnabled()
            onNodeWithText("Applies to every repeat").assertExists()

            onNodeWithText("Save my reminders").performClick()
            waitUntil(timeoutMillis = 5_000) { repository.reminderWrites.isNotEmpty() }
            val chosen = listOf(ReminderChoice.Timed(60), ReminderChoice.Timed(5), ReminderChoice.Timed(1440))
            assertEquals(listOf(ReminderWrite("swimming", "2026-12-22T16:30", chosen)), repository.reminderWrites)
            waitFor(hasText("1 hour before, 5 minutes before, 1 day before"))
            onNodeWithText("Your reminders").assertExists()
        }

    @Test
    fun savingWithNoneChosenTurnsThemOff() =
        test { repository ->
            onNodeWithText("Use my default").assertDoesNotExist()
            onNodeWithText("1 hour before").performClick()
            onNodeWithText("Save my reminders").performClick()

            waitFor(hasText("No reminder"))
            assertEquals(listOf(ReminderWrite("swimming", "2026-12-22T16:30", emptyList())), repository.reminderWrites)
        }

    @Test
    fun useMyDefaultGoesBackToIt() =
        test(repositoryWithOwn(ReminderChoice.Timed(5))) { repository ->
            // One the member has shows without asking for the other times.
            onNodeWithText("5 minutes before").assertIsSelected()
            onNodeWithText("Use my default").performClick()

            waitFor(hasText("Your default reminder"))
            assertEquals(listOf(ReminderWrite("swimming", "2026-12-22T16:30", null)), repository.reminderWrites)
        }

    @Test
    fun closingWithChangesAsksFirst() =
        test { repository ->
            onNodeWithText("1 day before").performClick()
            onNodeWithContentDescription("Close").performClick()

            waitFor(hasText("Discard", substring = true))
            assertEquals(emptyList(), repository.reminderWrites)
        }
}
