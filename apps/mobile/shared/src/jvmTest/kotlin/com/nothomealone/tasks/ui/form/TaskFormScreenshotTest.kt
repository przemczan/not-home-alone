package com.nothomealone.tasks.ui.form

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.auth.MemberRole
import com.nothomealone.calendar.CalendarFixture
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.modules.ModulePermission
import com.nothomealone.repeat.Repeat
import com.nothomealone.repeat.RepeatEnd
import com.nothomealone.tasks.FakeTasksRepository
import com.nothomealone.tasks.data.ChecklistStep
import com.nothomealone.tasks.data.TaskAssignee
import com.nothomealone.tasks.data.TaskCategory
import com.nothomealone.tasks.data.TaskPriority
import com.nothomealone.tasks.task
import com.nothomealone.tasks.taskViewer
import com.nothomealone.tasks.ui.TaskPanelHost
import com.nothomealone.tasks.ui.reminders.TaskReminderSettingViewModel
import com.nothomealone.tasks.ui.reminders.taskRemindersPanel
import com.nothomealone.tasks.ui.tap
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The task form with its pickers (design 9.3) and "When to remind you" in Tasks' dock, in light and dark, on a
 * 360 × 780 dp phone and at 200% text size, as `screenshots/screens/<design number>-<name>-<light|dark>.png`, as
 * Anna, a Parent, with the family of [CalendarFixture].
 */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class TaskFormScreenshotTest {
    private class Scene(
        val fontScale: Float = 1f,
        val height: Int = HEIGHT,
        val act: ComposeUiTest.() -> Unit = {},
        val content: @Composable () -> Unit,
    )

    /** Ola's piano practice with every field set. */
    private val piano =
        task(
            title = "Practise the piano",
            description = "The pieces for Saturday's lesson.",
            category = TaskCategory.Homework,
            priority = TaskPriority.High,
            assigneeId = "m4",
            ownerId = "m1",
            dueDate = LocalDate(2026, 12, 23),
            dueTime = LocalTime(17, 0),
            points = 10,
            checklist =
                listOf(
                    ChecklistStep("s1", "Scales", ticked = true),
                    ChecklistStep("s2", "Für Elise", ticked = false),
                    ChecklistStep("s3", "Sight-reading, ten minutes from the blue book", ticked = false),
                ),
            repeat = Repeat.Weekly(interval = 1, weekdays = setOf(DayOfWeek.TUESDAY, DayOfWeek.THURSDAY), ends = RepeatEnd.Never),
        )

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun form(
        request: TaskFormRequest,
        fontScale: Float = 1f,
        height: Int = HEIGHT,
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(fontScale, height, act) {
        val viewModel =
            remember {
                TaskFormViewModel(
                    request,
                    FakeTasksRepository(assignees = CalendarFixture.members.map { TaskAssignee(it.id, it.displayName) }),
                    FakeMembersRepository(CalendarFixture.members),
                    flowOf(taskViewer(memberId = "m1", role = MemberRole.Parent, permission = ModulePermission.Edit, rewardsOn = true)),
                    "Europe/Warsaw",
                    CalendarFixture.clock,
                )
            }
        TaskPanelHost { taskFormPanel(request, it, onClose = {}, onSaved = {}, viewModel) }
    }

    private fun reminders(fontScale: Float = 1f) =
        Scene(fontScale) {
            val viewModel = remember { TaskReminderSettingViewModel(FakeTasksRepository()) }
            TaskPanelHost { taskRemindersPanel(it, onClose = {}, viewModel) }
        }

    private fun ComposeUiTest.nameIt() {
        onNode(hasTestTag("task-form-title")).performTextInput("Clear the table")
        tap(hasText("Ola"))
        tap(hasText("Today"))
    }

    private val openTime: ComposeUiTest.() -> Unit = { tap(hasTestTag("task-form-time"), below = true) }
    private val openRepeat: ComposeUiTest.() -> Unit = { tap(hasTestTag("task-form-repeat"), below = true) }

    private val scenes: Map<String, Scene> =
        mapOf(
            "9.3-new-task" to form(TaskFormRequest.New()) { nameIt() },
            "9.3-new-task-text-200" to form(TaskFormRequest.New(), fontScale = 2f) { nameIt() },
            // Tall enough to show the whole form.
            "9.3-edit-task" to form(TaskFormRequest.Edit(piano), height = TALL_HEIGHT),
            "9.3-edit-task-text-200" to form(TaskFormRequest.Edit(piano), fontScale = 2f, height = TALL_HEIGHT_AT_LARGE_TEXT),
            "9.3-task-date" to form(TaskFormRequest.Edit(piano), act = openTime),
            "9.3-task-date-text-200" to form(TaskFormRequest.Edit(piano), fontScale = 2f, act = openTime),
            "9.3-task-repeat" to form(TaskFormRequest.Edit(piano), act = openRepeat),
            "9.3-task-repeat-text-200" to form(TaskFormRequest.Edit(piano), fontScale = 2f, act = openRepeat),
            "9.3-task-step" to form(TaskFormRequest.Edit(piano)) { tap(hasText("Für Elise"), below = true) },
            "9.1-task-reminders" to reminders(),
            "9.1-task-reminders-text-200" to reminders(fontScale = 2f),
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = scene.height) {
                        setContent {
                            CalendarStates.Host(mode) {
                                WithFontScale(scene.fontScale) {
                                    Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) { scene.content() }
                                }
                            }
                        }
                        waitForIdle()
                        scene.act(this)
                        waitForIdle()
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
        const val TALL_HEIGHT = 1200
        const val TALL_HEIGHT_AT_LARGE_TEXT = 2250
    }
}
