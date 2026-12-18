package com.nothomealone.tasks.ui.sheet

import app.cash.turbine.test
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.tasks.FakeTasksRepository
import com.nothomealone.tasks.TasksStates
import com.nothomealone.tasks.task
import com.nothomealone.tasks.taskViewer
import io.ktor.http.Headers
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
import kotlin.test.assertEquals

/** The task's sheet closes on its own once the task is deleted here, or is gone (design 9.2). */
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

    private val notFound = ApiProblemException(ApiProblem(type = "/problems/not-found", title = "Not found", status = 404), Headers.Empty)

    @Test
    fun aLoadedTaskNotFoundAsItLoadsAgainClosesTheSheetAsGone() =
        runTest {
            viewModel.closed.test {
                expectNoEvents()

                // Deleted elsewhere: loading it again keeps what was loaded, marked stale with the server's 404.
                repository.taskStates.value = mapOf("t1" to LoadState.Content(loaded, FakeTasksRepository.LOADED_AT, notFound))

                assertEquals(TaskClosed.Gone, awaitItem())
                awaitComplete()
            }
        }

    @Test
    fun aTaskNotFoundAtItsFirstLoadClosesTheSheetAsGone() =
        runTest {
            repository.taskStates.value = mapOf("t1" to LoadState.Error(notFound))

            viewModel.closed.test {
                assertEquals(TaskClosed.Gone, awaitItem())
                awaitComplete()
            }
        }

    @Test
    fun deletingItHereClosesTheSheetAsDeletedOnly() =
        runTest {
            viewModel.closed.test {
                viewModel.onDelete(loaded, scope = null)

                assertEquals(TaskClosed.Deleted, awaitItem())
                awaitComplete()
            }
        }
}
