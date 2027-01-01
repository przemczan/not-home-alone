package com.nothomealone.tasks.ui

import com.nothomealone.tasks.FakeTasksRepository
import com.nothomealone.tasks.FakeTasksRepository.Call
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.task
import com.nothomealone.tasks.taskViewer
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.take
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue

/** A task ticked shows done at once, while its tick waits for the server, as the web's does (use-task-actions.tsx). */
@OptIn(ExperimentalCoroutinesApi::class)
class TaskActionsTest {
    private val viewer = taskViewer()

    @Test
    fun aTasksTickWaitsWhileTheServerMarksItDone() =
        runTest {
            val open = task(id = "t1")
            val answer = CompletableDeferred<Unit>()
            val repository = FakeTasksRepository(listOf(open)).apply { markDoneAnswer = answer }
            val actions = TaskActions(repository, MutableStateFlow(viewer), backgroundScope)

            actions.markDone(open)
            runCurrent()

            val shown = actions.justTicked.value.getValue("t1")
            assertEquals(TaskStatus.Done, shown.status)
            assertFalse(viewer.mayTick(shown, actions.marking.value))
            // An untick, or a second tick, before the server answered sends nothing.
            actions.undoDone(shown)
            actions.markDone(open)
            runCurrent()
            assertEquals(listOf<Call>(Call.MarkDone("t1")), repository.calls)

            answer.complete(Unit)
            runCurrent()

            val done = actions.justTicked.value.getValue("t1")
            assertEquals(emptySet(), actions.marking.value)
            assertTrue(viewer.mayTick(done, actions.marking.value))
            actions.undoDone(done)
            runCurrent()
            assertEquals(listOf(Call.MarkDone("t1"), Call.UndoDone("t1"), Call.Refresh("tasks all")), repository.calls)
        }

    @Test
    fun anApprovedTasksCircleWaitsUntilTheListsLoadedAgain() =
        runTest {
            val waiting = listOf("t1", "t2", "t3").map { task(id = it, status = TaskStatus.WaitingForApproval) }
            val reloaded = CompletableDeferred<Unit>()
            val repository = FakeTasksRepository(waiting).apply { refreshAnswer = reloaded }
            val actions = TaskActions(repository, MutableStateFlow(viewer), backgroundScope)

            actions.approve(waiting.first())
            actions.approveAll(waiting.drop(1))
            runCurrent()
            assertEquals(setOf("t1", "t2", "t3"), actions.deciding.value)
            // A second tap meanwhile asks nothing.
            actions.approve(waiting.first())
            runCurrent()
            assertEquals(3, repository.calls.filterIsInstance<Call.Approve>().size)

            reloaded.complete(Unit)
            runCurrent()
            assertEquals(emptySet(), actions.deciding.value)
        }

    @Test
    fun oneRefusedDoesNotStopApprovingTheOthers() =
        runTest {
            val waiting = listOf("t1", "t2", "t3").map { task(id = it, status = TaskStatus.WaitingForApproval) }
            val repository = FakeTasksRepository(waiting)
            val actions = TaskActions(repository, MutableStateFlow(viewer), backgroundScope)

            repository.failNext(FakeTasksRepository.stateChanged())
            actions.approveAll(waiting)
            runCurrent()

            val (approved, failed) = actions.notices.take(2).toList()
            assertEquals(listOf("t2", "t3"), assertIs<TaskNotice.ApprovedAll>(approved).tasks.map { it.id })
            assertIs<TaskNotice.Failed>(failed)
            assertEquals(emptySet(), actions.deciding.value)
        }

    @Test
    fun aRefusedUndoShowsTheTaskDoneAgainUntilItsNoticeGoes() =
        runTest {
            val open = task(id = "t1")
            val repository = FakeTasksRepository(listOf(open))
            val actions = TaskActions(repository, MutableStateFlow(viewer), backgroundScope)
            actions.markDone(open)
            val marked = assertIs<TaskNotice.Done>(actions.notices.first())

            repository.failNext(IllegalStateException("No connection"))
            actions.undoDone(marked.task)
            // The snackbar whose Undo it was goes at once.
            actions.settle(marked)
            assertEquals(TaskStatus.Open, actions.justTicked.value["t1"]?.status)

            val failed = assertIs<TaskNotice.Failed>(actions.notices.first())
            assertEquals(marked.task, actions.justTicked.value["t1"])
            actions.settle(checkNotNull(failed.stillDone))
            assertEquals(emptyMap(), actions.justTicked.value)
        }
}
