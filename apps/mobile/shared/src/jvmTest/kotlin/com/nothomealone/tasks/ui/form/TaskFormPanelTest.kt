package com.nothomealone.tasks.ui.form

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.compose.ui.unit.dp
import com.nothomealone.auth.MemberRole
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.modules.ModulePermission
import com.nothomealone.repeat.Repeat
import com.nothomealone.repeat.RepeatEnd
import com.nothomealone.tasks.FakeTasksRepository
import com.nothomealone.tasks.OTHER
import com.nothomealone.tasks.data.ChecklistStep
import com.nothomealone.tasks.data.NewTask
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskCategory
import com.nothomealone.tasks.data.TaskFormError
import com.nothomealone.tasks.data.TaskPriority
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.task
import com.nothomealone.tasks.taskViewer
import com.nothomealone.tasks.ui.TaskPanelHost
import com.nothomealone.tasks.ui.tap
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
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
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Instant

/** The task form and its pickers in the dock (design 9.3), on its view model over the fake repository. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class TaskFormPanelTest {
    private val saved = mutableListOf<Task>()
    private var closed = 0
    private var open by mutableStateOf(true)

    private val title = hasTestTag("task-form-title")
    private val save = hasTestTag("task-form-save")
    private val addStep = hasTestTag("task-form-add-step")
    private val points = hasSetTextAction() and hasContentDescription("Points")
    private val close = hasContentDescription("Close")
    private val rewardsParent = taskViewer(role = MemberRole.Parent, permission = ModulePermission.Edit, rewardsOn = true)

    @BeforeTest
    fun setMain() {
        // The view model's changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** The form open on [request], tall enough that nothing scrolls. */
    private fun test(
        request: TaskFormRequest = TaskFormRequest.New(),
        viewer: TaskViewer = taskViewer(),
        block: ComposeUiTest.(FakeTasksRepository) -> Unit,
    ) = runDesktopComposeUiTest(width = 400, height = 1600) {
        val repository = FakeTasksRepository(tasks = listOfNotNull((request as? TaskFormRequest.Edit)?.task))
        val viewModel = TaskFormViewModel(request, repository, FakeMembersRepository(members), flowOf(viewer), ZONE, clock)
        setContent {
            NhaTheme {
                TaskPanelHost { snackbar ->
                    if (!open) return@TaskPanelHost null
                    taskFormPanel(
                        request = request,
                        snackbar = snackbar,
                        onClose = {
                            closed++
                            open = false
                        },
                        onSaved = {
                            saved += it
                            open = false
                        },
                        viewModel = viewModel,
                    )
                }
            }
        }
        waitFor(save)
        waitForIdle()
        block(repository)
    }

    private fun chip(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.RadioButton)

    private fun ComposeUiTest.saveAndWait() {
        tap(save)
        waitUntil(timeoutMillis = 5_000) { saved.size == 1 }
    }

    private fun FakeTasksRepository.created(): NewTask = (calls.single() as FakeTasksRepository.Call.Create).task

    private fun FakeTasksRepository.changes() = (calls.single() as FakeTasksRepository.Call.Change).changes

    @Test
    fun aNewTaskStartsOnItsNameAndIsMadeWithWhatWasSet() =
        test { repository ->
            onNode(title).assertIsFocused()
            tap(save)
            waitFor(hasText("Give the task a title."))
            assertTrue(repository.calls.isEmpty())

            onNode(title).performTextInput("Practise the piano")
            tap(chip("Ola"))
            tap(chip("Tomorrow"))
            tap(hasText("Priority"))
            tap(hasText("High"))
            tap(hasText("Steps"))
            onNode(addStep).performTextInput("Scales")
            onNode(addStep).performImeAction()
            // Typed but not added yet, it isn't lost.
            onNode(addStep).performTextInput("Etude")
            saveAndWait()

            assertEquals(
                NewTask(
                    title = "Practise the piano",
                    description = "",
                    category = TaskCategory.Other,
                    priority = TaskPriority.High,
                    assigneeId = OTHER,
                    private = false,
                    dueDate = LocalDate(2026, 12, 18),
                    dueTime = null,
                    checklist = listOf("Scales", "Etude"),
                    repeat = null,
                ),
                repository.created(),
            )
        }

    @Test
    fun aDayAndTimeArePickedTogetherAndTheTimeTakenAway() =
        test(TaskFormRequest.New(title = "Practise the piano")) { repository ->
            tap(hasText("Other day"))
            tap(hasTestTag("date-2026-12-23"))
            tap(chip("17:00"))
            tap(hasText("Set Wed 23 Dec at 17:00"))
            onNode(chip("Wed 23 Dec")).assertIsSelected()
            tap(hasTestTag("task-form-time") and hasText("17:00"))
            tap(chip("No time"))
            tap(hasText("Set Wed 23 Dec"))
            saveAndWait()

            assertEquals(LocalDate(2026, 12, 23) to null, repository.created().let { it.dueDate to it.dueTime })
        }

    @Test
    fun aRepeatWithoutADayStartsToday() =
        test(TaskFormRequest.New(title = "Practise the piano")) { repository ->
            tap(hasText("Repeat"))
            tap(hasTestTag("repeat-set"))
            onNode(chip("Today")).assertIsSelected()
            saveAndWait()

            val created = repository.created()
            assertEquals(LocalDate(2026, 12, 17), created.dueDate)
            assertEquals(Repeat.Weekly(1, setOf(DayOfWeek.THURSDAY), RepeatEnd.Never), created.repeat)
        }

    @Test
    fun closingWithChangesAsksAndAPickerDoesNot() =
        test {
            onNode(title).performTextInput("Practise the piano")
            tap(hasText("Other day"))
            tap(hasTestTag("date-2026-12-23"))
            tap(close)
            onNode(title and hasText("Practise the piano")).assertExists()
            tap(close)
            waitFor(hasText("Discard your changes?"))
            assertEquals(0, closed)
            tap(hasText("Discard the changes"))

            assertEquals(1, closed)
            assertTrue(saved.isEmpty())
        }

    @Test
    fun stepsAreChangedMovedAndRemovedFromTheirPanel() =
        test(TaskFormRequest.Edit(piano)) { repository ->
            tap(hasText("Etude"))
            onNode(hasSetTextAction() and hasContentDescription("Step 2")).performTextReplacement("Für Elise")
            tap(hasText("Move up"))
            tap(hasText("Sight-reading"))
            tap(hasText("Remove the step"))
            saveAndWait()

            assertEquals(listOf("s2" to "Für Elise", "s1" to "Scales"), repository.changes().checklist?.map { it.id to it.text })
        }

    @Test
    fun aStepIsDraggedByItsHandle() =
        test(TaskFormRequest.Edit(piano)) { repository ->
            onNode(hasText("Scales") and hasRole(Role.Button)).performTouchInput {
                down(centerRight.copy(x = right - 24.dp.toPx()))
                repeat(8) { moveBy(center.copy(x = 0f, y = height / 4f)) }
                up()
            }
            waitForIdle()
            saveAndWait()

            assertEquals(listOf("s2", "s3", "s1"), repository.changes().checklist?.map { it.id })
        }

    @Test
    fun aParentGivesPointsFromZeroToAHundred() =
        test(TaskFormRequest.New(title = "Practise the piano"), rewardsParent) { repository ->
            tap(hasContentDescription("More"))
            onNode(points and hasText("5")).assertExists()
            onNode(points).performTextReplacement("150")
            waitFor(hasText("Enter a whole number from 0 to 100."))
            tap(save)
            assertTrue(repository.calls.isEmpty())

            onNode(points).performTextReplacement("42")
            saveAndWait()
            assertEquals(42, repository.created().points)
        }

    @Test
    fun pointsShowOnlyWhereTheyMayBeSet() {
        test(viewer = rewardsParent.copy(rewardsOn = false)) { onNode(points).assertDoesNotExist() }
        test(viewer = taskViewer(permission = ModulePermission.Edit, rewardsOn = true)) { onNode(points).assertDoesNotExist() }
        test(TaskFormRequest.Edit(task(points = 5, status = TaskStatus.Done)), rewardsParent) { onNode(points).assertDoesNotExist() }
    }

    @Test
    fun aPrivateTaskIsGivenToNobodyElseAndHasNoPoints() =
        test(viewer = rewardsParent) {
            onNode(points).assertExists()
            tap(hasText("Private"))

            onNode(hasTestTag("task-form-private")).assertExists()
            onNode(chip("Anyone")).assertDoesNotExist()
            onNode(points).assertDoesNotExist()
        }

    @Test
    fun aRefusalShowsOnItsFieldAndAFailureOverTheDock() =
        test(TaskFormRequest.New(title = "Practise the piano"), rewardsParent) { repository ->
            repository.failNextSave(TaskFormError.AssigneeNotAllowed)
            tap(chip("Ola"))
            tap(save)
            waitFor(hasText("The task can't be given to this member."))

            repository.failNextSave(TaskFormError.PointsNeedRewards)
            tap(save)
            waitFor(hasText("Points need Rewards, which is switched off. Set the points to 0."))

            repository.failNext(IllegalStateException("offline"))
            tap(save)
            waitFor(hasText("The task couldn't be saved. Try again."))
            onNode(title and hasText("Practise the piano")).assertExists()
            assertTrue(saved.isEmpty())
        }

    private companion object {
        const val ZONE = "Europe/Warsaw"

        val clock: Clock =
            object : Clock {
                override fun now(): Instant = Instant.parse("2026-12-17T11:00:00Z")
            }

        val members: List<Member> =
            listOf(
                Member("m1", "Anna Nowak", "teal", avatarUrl = null, state = MemberState.Active),
                Member(OTHER, "Ola Nowak", "pink", avatarUrl = null, state = MemberState.Active),
            )

        val piano: Task =
            task(
                title = "Practise the piano",
                dueTime = LocalTime(17, 0),
                checklist =
                    listOf(
                        ChecklistStep("s1", "Scales", ticked = true),
                        ChecklistStep("s2", "Etude", ticked = false),
                        ChecklistStep("s3", "Sight-reading", ticked = false),
                    ),
            )
    }
}
