package com.nothomealone.tasks.ui.task

import app.cash.turbine.test
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.tasks.FakeTasksRepository
import com.nothomealone.tasks.TasksStates
import com.nothomealone.tasks.task
import com.nothomealone.tasks.taskViewer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test

/** The task's panel closes on its own once the task is deleted here (design 9.2). */
@OptIn(ExperimentalCoroutinesApi::class)
class TaskViewModelTest {
    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private val loaded = task(id = "t1")
    private val repository = FakeTasksRepository(listOf(loaded))

    // Made in the test, once the main dispatcher is set.
    private val viewModel by lazy { TaskViewModel("t1", repository, FakeMembersRepository(TasksStates.members), flowOf(taskViewer())) }

    @Test
    fun deletingItHereSaysSoOnce() =
        runTest {
            viewModel.deleted.test {
                viewModel.onDelete(loaded, scope = null)

                awaitItem()
                expectNoEvents()
            }
        }
}
