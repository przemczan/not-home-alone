package com.nothomealone.tasks.ui.form

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.auth.MemberRole
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.modules.ModulePermission
import com.nothomealone.tasks.FakeTasksRepository
import com.nothomealone.tasks.OTHER
import com.nothomealone.tasks.data.NewTask
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskCategory
import com.nothomealone.tasks.data.TaskFormError
import com.nothomealone.tasks.data.TaskPriority
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.taskViewer
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Instant

/** The task form's own behaviour (design 9.3), on its view model over the fake repository. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class TaskFormSheetTest {
    private val saved = mutableListOf<Task>()
    private var dismissed = 0

    @BeforeTest
    fun setMain() {
        // The view model's changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** The form open on [request] over [repository], tall enough that nothing scrolls. */
    private fun test(
        request: TaskFormRequest = TaskFormRequest.New,
        repository: FakeTasksRepository = FakeTasksRepository(),
        viewer: TaskViewer = taskViewer(),
        block: ComposeUiTest.(FakeTasksRepository) -> Unit,
    ) = runDesktopComposeUiTest(width = 360, height = 2400) {
        val viewModel = TaskFormViewModel(request, repository, FakeMembersRepository(members), flowOf(viewer), ZONE, clock)
        setContent {
            NhaTheme {
                Box(modifier = Modifier.fillMaxSize()) {
                    TaskFormSheet(request = request, onDismiss = { dismissed++ }, onSaved = { saved += it }, viewModel = viewModel)
                }
            }
        }
        waitFor(hasTestTag("task-form-save"))
        waitForIdle()
        block(repository)
    }

    private fun chip(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Checkbox)

    private val closeButton = hasContentDescription("Close") and hasRole(Role.Button)

    private val title = hasSetTextAction() and hasContentDescription("Title")

    private val save = hasTestTag("task-form-save")

    private val points = hasSetTextAction() and hasContentDescription("Points")

    private val rewardsParent = taskViewer(role = MemberRole.Parent, permission = ModulePermission.Edit, rewardsOn = true)

    @Test
    fun closingWithTypedChangesAsksAndKeepsOrDiscardsThem() =
        test {
            onNode(title).performTextInput("Practise the piano")
            waitForIdle()

            // Back and Escape take the same path; on the desktop Back is Escape. The first closes the keyboard.
            repeat(2) { onNode(hasText("New task")).performKeyInput { pressKey(Key.Escape) } }
            waitFor(hasText("Discard your changes?"))
            onNode(hasText("Keep editing") and hasRole(Role.Button)).performClick()
            waitForIdle()
            onNode(hasText("Discard your changes?")).assertDoesNotExist()
            onNode(title and hasText("Practise the piano")).assertExists()
            assertEquals(0, dismissed)

            onNode(closeButton).performClick()
            waitFor(hasText("Discard your changes?"))
            onNode(hasText("Discard") and hasRole(Role.Button)).performClick()
            waitUntil(timeoutMillis = 5_000) { dismissed == 1 }
            assertTrue(saved.isEmpty())
        }

    @Test
    fun closingWithNothingChangedDoesNotAsk() =
        test {
            onNode(closeButton).performClick()

            waitUntil(timeoutMillis = 5_000) { dismissed == 1 }
            onNode(hasText("Discard your changes?")).assertDoesNotExist()
        }

    @Test
    fun aPrivateTaskIsGivenToNobodyElse() =
        test {
            onNode(hasText("Given to")).assertExists()

            onNode(hasText("Private") and hasRole(Role.Switch)).performClick()
            waitForIdle()

            onNode(hasText("Given to")).assertDoesNotExist()
            onNode(chip("Anyone")).assertDoesNotExist()
        }

    @Test
    fun aRefusedAssigneeShowsOnGivenTo() =
        test { repository ->
            repository.failNextSave(TaskFormError.AssigneeNotAllowed)
            onNode(title).performTextInput("Practise the piano")
            onNode(chip("Ola Nowak")).performClick()
            onNode(save).performClick()

            waitFor(hasText("The task can't be given to this member."))
            assertTrue(saved.isEmpty())
            assertEquals(0, dismissed)
        }

    @Test
    fun saveIsOffUntilTheTaskHasATitle() =
        test { repository ->
            onNode(save).assertIsNotEnabled()
            onNode(save).performClick()
            waitForIdle()

            assertTrue(repository.calls.isEmpty())
        }

    @Test
    fun aNewTaskIsMadeWithTheFormsValuesAndTheFormCloses() =
        test { repository ->
            onNode(title).performTextInput("Practise the piano")
            onNode(chip("Ola Nowak")).performClick()
            onNode(hasText("High")).performClick()
            onNode(hasTestTag("task-form-add-step")).performClick()
            onNode(hasSetTextAction() and hasContentDescription("Step 1")).performTextInput("Scales")
            waitForIdle()
            onNode(save).performClick()

            waitUntil(timeoutMillis = 5_000) { dismissed == 1 }
            val created = (repository.calls.single() as FakeTasksRepository.Call.Create).task
            assertEquals(
                NewTask(
                    title = "Practise the piano",
                    description = "",
                    category = TaskCategory.Other,
                    priority = TaskPriority.High,
                    assigneeId = OTHER,
                    private = false,
                    dueDate = null,
                    dueTime = null,
                    checklist = listOf("Scales"),
                    repeat = null,
                ),
                created,
            )
            assertEquals(listOf("Practise the piano"), saved.map { it.title })
        }

    @Test
    fun aParentGivesANewTaskPointsWhileRewardsIsOn() =
        test(viewer = rewardsParent) { repository ->
            onNode(hasText("0 to 100. A Child's task with points waits for a Parent's approval once done.")).assertExists()
            onNode(title).performTextInput("Practise the piano")
            onNode(points).performTextReplacement("5")
            waitForIdle()
            onNode(save).performClick()

            waitUntil(timeoutMillis = 5_000) { dismissed == 1 }
            assertEquals(5, (repository.calls.single() as FakeTasksRepository.Call.Create).task.points)
        }

    @Test
    fun pointsOver100AreRefusedOnTheField() =
        test(viewer = rewardsParent) { repository ->
            onNode(title).performTextInput("Practise the piano")
            onNode(points).performTextReplacement("150")
            waitForIdle()

            onNode(hasText("Enter a whole number from 0 to 100.")).assertExists()
            onNode(save).assertIsNotEnabled()
            assertTrue(repository.calls.isEmpty())
        }

    @Test
    fun thereIsNoPointsFieldWhileRewardsIsOffNorForAChild() {
        test(viewer = rewardsParent.copy(rewardsOn = false)) { onNode(points).assertDoesNotExist() }
        test(viewer = taskViewer(permission = ModulePermission.Edit, rewardsOn = true)) { onNode(points).assertDoesNotExist() }
    }

    @Test
    fun aPrivateTaskHasNoPoints() =
        test(viewer = rewardsParent) {
            onNode(points).assertExists()

            onNode(hasText("Private") and hasRole(Role.Switch)).performClick()
            waitForIdle()

            onNode(points).assertDoesNotExist()
        }

    @Test
    fun pointsRefusedAsRewardsIsOffShowOnTheField() =
        test(viewer = rewardsParent) { repository ->
            repository.failNextSave(TaskFormError.PointsNeedRewards)
            onNode(title).performTextInput("Practise the piano")
            onNode(points).performTextReplacement("5")
            waitForIdle()
            onNode(save).performClick()

            waitFor(hasText("Points need Rewards, which is switched off. Set the points to 0."))
            assertEquals(0, dismissed)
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
    }
}
