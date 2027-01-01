package com.nothomealone.tasks

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeRight
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.tasks.FakeTasksRepository.Call
import com.nothomealone.tasks.data.SENT_BACK_REASON_MAX_LENGTH
import com.nothomealone.tasks.rewards.RewardsRoute
import com.nothomealone.tasks.ui.tap
import com.nothomealone.tasks.ui.taskRowTag
import com.nothomealone.ui.components.hasRole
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
import kotlin.test.assertTrue

/**
 * Approval and points on the Tasks screen: what waits comes first for a Parent, who approves
 * it or sends it back, a Child sees first what came back, and points show only while Rewards is on.
 */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class TasksApprovalTest {
    @BeforeTest
    fun setMain() {
        // The view model's changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private val options = hasContentDescription("More options")
    private val reason = hasTestTag("task-send-back-reason")

    private fun row(id: String) = hasTestTag(taskRowTag(id))

    private fun ComposeUiTest.topOf(heading: String): Float = onNode(hasText(heading) and isHeading()).fetchSemanticsNode().boundsInRoot.top

    /** Ola's room open, with why it goes back being asked. */
    private fun ComposeUiTest.sendRoomBack(repository: FakeTasksRepository) {
        show(TasksScreenHost(repository))
        tap(row("room"))
        tap(hasText("Send back") and hasRole(Role.Button))
        waitFor(reason)
    }

    @Test
    fun aParentSeesWhatWaitsFirstAndApprovesItWithUndo() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            val repository = FakeTasksRepository(TasksStates.all)
            show(TasksScreenHost(repository))
            assertTrue(topOf("Waiting for your approval") < topOf("Today"))
            onNode(hasText("10 points") and hasAnyAncestor(row("room")), useUnmergedTree = true).assertExists()

            tap(row("room"))
            tap(hasTestTag("task-approve"))

            waitFor(hasText("Approved: 10 points for Ola"))
            tap(hasText("Undo") and hasRole(Role.Button))
            waitUntil(timeoutMillis = 5_000) { Call.UndoDone("room") in repository.calls }
        }

    @Test
    fun aTapOrASwipeOnWhatWaitsApprovesIt() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            val repository = FakeTasksRepository(TasksStates.all)
            show(TasksScreenHost(repository))

            tap(hasContentDescription("Approve Tidy your room"))
            waitFor(hasText("Approved: 10 points for Ola"))
            onNode(row("dishes")).performTouchInput { swipeRight() }

            waitUntil(timeoutMillis = 5_000) { repository.calls.filterIsInstance<Call.Approve>().size == 2 }
            assertEquals(listOf<Call>(Call.Approve("room"), Call.Approve("dishes")), repository.calls.filterIsInstance<Call.Approve>())
        }

    @Test
    fun approveAllSaysItOnceAndOneUndoOpensThemAll() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            val repository = FakeTasksRepository(TasksStates.all)
            show(TasksScreenHost(repository))

            tap(options)
            tap(hasTestTag("tasks-approve-all"))

            waitFor(hasText("2 tasks approved"))
            tap(hasText("Undo") and hasRole(Role.Button))
            waitUntil(timeoutMillis = 5_000) {
                repository.calls.containsAll(listOf(Call.UndoDone("room"), Call.UndoDone("dishes")))
            }
        }

    @Test
    fun aChildSeesWhatWasSentBackAndWhyFirst() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            show(TasksScreenHost(FakeTasksRepository(TasksStates.olas, memberId = OTHER), TasksStates.ola))

            assertTrue(topOf("Sent back") < topOf("Today"))
            // What waits for a Parent is done for her, so it follows what is still to do.
            assertTrue(topOf("Today") < topOf("Done, a Parent will take a look"))

            fun inBed(text: String) =
                onNode(hasText(text) and hasAnyAncestor(row("bed")), useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
            assertTrue(inBed("5 points").left > inBed("The pillows are on the floor").right, "The points stand at the row's end")
        }

    @Test
    fun rewardsOpenFromTheOptions() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            val host = show(TasksScreenHost(FakeTasksRepository(TasksStates.all)))

            tap(options)
            tap(hasTestTag("tasks-rewards"))

            assertEquals(listOf<Any>(RewardsRoute), host.pushed)
        }

    @Test
    fun nothingAboutPointsShowsWhileRewardsIsOff() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            show(TasksScreenHost(FakeTasksRepository(TasksStates.all), TasksStates.parent.copy(rewardsOn = false)))
            onNode(hasText("points", substring = true)).assertDoesNotExist()
            tap(options)
            waitFor(hasTestTag("tasks-reminders"))
            onNode(hasTestTag("tasks-rewards")).assertDoesNotExist()
            tap(hasContentDescription("Close"))

            // Approving needs no Rewards.
            tap(row("room"))
            tap(hasTestTag("task-approve"))

            waitFor(hasText("Tidy your room approved."))
        }

    @Test
    fun theReasonStopsAtItsLimit() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            val repository = FakeTasksRepository(TasksStates.all)
            sendRoomBack(repository)

            onNode(reason).performTextInput("a".repeat(SENT_BACK_REASON_MAX_LENGTH))
            // Past 200 characters, what is typed doesn't go in.
            onNode(reason).performTextInput("b")
            tap(hasTestTag("task-send-back-confirm"))

            waitFor(hasText("Tidy your room sent back."))
            assertEquals(listOf<Call>(Call.SendBack("room", "a".repeat(SENT_BACK_REASON_MAX_LENGTH))), repository.calls)
        }

    @Test
    fun anotherParentDecidingFirstClosesThePanelAndSaysTheTaskChanged() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            val repository = FakeTasksRepository(TasksStates.all)
            sendRoomBack(repository)
            repository.failNext(FakeTasksRepository.stateChanged())

            onNode(reason).performTextInput("Not yet")
            tap(hasTestTag("task-send-back-confirm"))

            waitFor(hasText("The task changed in the meantime, so this wasn't done. It now shows as it is."))
            waitUntil(timeoutMillis = 5_000) { onAllNodes(reason).fetchSemanticsNodes().isEmpty() }
            assertTrue(Call.Refresh("tasks all") in repository.calls)
        }

    // With points a tick opens the Done! panel instead (WellDonePanelTest).
    @Test
    fun aChildTickingATaskWhileRewardsIsOffGetsTheSnackbar() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            show(TasksScreenHost(FakeTasksRepository(TasksStates.olas, memberId = OTHER), taskViewer(memberId = OTHER)))

            tap(hasTestTag("task-tick-piano"))

            waitFor(hasText("“Practise the piano” is done", substring = true))
            onNode(hasTestTag("task-well-done-close")).assertDoesNotExist()
        }
}
