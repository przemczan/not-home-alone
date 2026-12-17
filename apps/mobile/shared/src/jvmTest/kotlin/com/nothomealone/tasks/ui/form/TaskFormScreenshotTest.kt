package com.nothomealone.tasks.ui.form

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.CalendarFixture
import com.nothomealone.repeat.Repeat
import com.nothomealone.repeat.RepeatEnd
import com.nothomealone.tasks.data.ChecklistStep
import com.nothomealone.tasks.data.TaskAssignee
import com.nothomealone.tasks.task
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The task form (design 9.3) in light and dark, on a 360 dp wide phone, as
 * `screenshots/screens/9.3-<name>-<light|dark>.png`: a new task as it opens, and Ola's piano practice to edit,
 * whole, so its steps show below the fold, with the family of [CalendarFixture].
 */
@OptIn(ExperimentalTestApi::class)
class TaskFormScreenshotTest {
    private val assignees = CalendarFixture.members.map { TaskAssignee(it.id, it.displayName) }

    private val piano =
        task(
            title = "Practise the piano",
            description = "The pieces for Saturday's lesson.",
            assigneeId = "m4",
            ownerId = "m1",
            dueDate = LocalDate(2026, 12, 17),
            dueTime = LocalTime(17, 0),
            checklist =
                listOf(
                    ChecklistStep("s1", "Scales", ticked = true),
                    ChecklistStep("s2", "Für Elise", ticked = false),
                    ChecklistStep("s3", "Sight-reading", ticked = false),
                ),
            repeat = Repeat.Weekly(interval = 1, weekdays = setOf(DayOfWeek.TUESDAY, DayOfWeek.THURSDAY), ends = RepeatEnd.Never),
        )

    private fun form(
        draft: TaskDraft,
        isNew: Boolean,
    ): TaskFormUiState =
        TaskFormUiState(
            draft = draft,
            isNew = isNew,
            canSave = !isNew,
            assignees = assignees,
            members = CalendarFixture.members,
            memberId = "m1",
            today = LocalDate(2026, 12, 17),
            nextHour = LocalTime(13, 0),
        )

    /** Each scene's state and the window's height: the edit scene is tall enough to show the whole form. */
    private val scenes: Map<String, Pair<TaskFormUiState, Int>> =
        mapOf(
            "9.3-new-task" to (form(newTaskDraft(), isNew = true) to HEIGHT),
            "9.3-edit-task" to (form(taskDraftOf(piano), isNew = false) to TALL_HEIGHT),
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            val (uiState, height) = scene
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = height) {
                        setContent {
                            NhaTheme(mode) {
                                Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
                                    TaskFormContent(
                                        state = rememberBottomSheetState(BottomSheetValue.Expanded, fullHeight = true),
                                        uiState = uiState,
                                        actions = TaskFormActions(),
                                    )
                                }
                            }
                        }
                        waitForIdle()
                        // A sheet is a popup, a root of its own over the screen's: the last root shows all.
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
        const val TALL_HEIGHT = 1280
    }
}
