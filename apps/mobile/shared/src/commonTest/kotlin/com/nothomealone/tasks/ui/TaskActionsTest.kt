package com.nothomealone.tasks.ui

import com.nothomealone.tasks.FakeTasksRepository
import com.nothomealone.tasks.FakeTasksRepository.Call
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.task
import com.nothomealone.tasks.taskViewer
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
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

            val shown = actions.justDone.value.getValue("t1")
            assertEquals(TaskStatus.Done, shown.status)
            assertFalse(viewer.mayTick(shown, actions.marking.value))
            // An untick, or a second tick, before the server answered sends nothing.
            actions.undoDone(shown)
            actions.markDone(open)
            runCurrent()
            assertEquals(listOf<Call>(Call.MarkDone("t1")), repository.calls)

            answer.complete(Unit)
            runCurrent()

            val done = actions.justDone.value.getValue("t1")
            assertEquals(emptySet(), actions.marking.value)
            assertTrue(viewer.mayTick(done, actions.marking.value))
            actions.undoDone(done)
            runCurrent()
            assertEquals(listOf(Call.MarkDone("t1"), Call.UndoDone("t1")), repository.calls)
        }
}
