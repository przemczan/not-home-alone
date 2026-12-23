package com.nothomealone.tasks.ui.reminders

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.tasks.FakeTasksRepository
import com.nothomealone.tasks.data.TaskReminderSetting
import com.nothomealone.tasks.ui.TaskPanelHost
import com.nothomealone.tasks.ui.tap
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.LocalTime
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** "When to remind you" in Tasks' dock, on its view model over the fake repository: 08:00 and 1 hour before. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class TaskRemindersPanelTest {
    private val repository = FakeTasksRepository()
    private var open by mutableStateOf(true)
    private val save = hasText("Save the reminders") and hasRole(Role.Button)

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun test(block: ComposeUiTest.() -> Unit) =
        runComposeUiTest {
            val viewModel = TaskReminderSettingViewModel(repository)
            setContent {
                NhaTheme { TaskPanelHost { if (open) taskRemindersPanel(it, onClose = { open = false }, viewModel) else null } }
            }
            waitFor(hasText("When to remind you"))
            block()
        }

    private fun chip(text: String) = hasText(text) and hasRole(Role.RadioButton)

    @Test
    fun aChoiceIsSavedWithTheButtonWhichClosesThePanel() =
        test {
            waitFor(hasTestTag("task-reminders-day-time") and hasText("08:00"))
            onNode(chip("1 hour before")).assertIsSelected()
            tap(chip("1 day before"), below = true)
            assertTrue(repository.calls.isEmpty())
            tap(save)

            waitFor(hasText("Reminders saved"))
            assertFalse(open)
            val sent = TaskReminderSetting(LocalTime(8, 0), minutesBefore = 1440)
            assertEquals(listOf<FakeTasksRepository.Call>(FakeTasksRepository.Call.SetReminderSetting(sent)), repository.calls)
        }

    @Test
    fun aFailedSaveKeepsTheChoiceAndClosingAsks() =
        test {
            repository.failNext(IllegalStateException("offline"))
            tap(chip("1 day before"), below = true)
            tap(save)
            waitFor(hasText("Your reminder setting couldn't be saved."))
            onNode(chip("1 day before")).assertIsSelected()

            tap(hasContentDescription("Close"))
            waitFor(hasText("Discard your changes?"))
            assertTrue(open)
        }

    @Test
    fun thereIsNothingToSaveWhileItLoadsAndItIsTriedAgainAfterAnError() {
        repository.reminderSettingState.value = LoadState.Loading
        test {
            onNode(save).assertIsNotEnabled()
            repository.reminderSettingState.value = LoadState.Error(IllegalStateException("offline"))
            waitFor(hasText("Your reminder setting couldn't be loaded."))
            onNode(hasText("Try again")).assertExists()
        }
    }
}
