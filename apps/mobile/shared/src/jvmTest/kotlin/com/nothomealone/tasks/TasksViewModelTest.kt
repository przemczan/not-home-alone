package com.nothomealone.tasks

import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.data.cache.LoadState
import com.nothomealone.tasks.data.DueGroup
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.ui.LoadMore
import com.nothomealone.tasks.ui.TaskNotice
import com.nothomealone.tasks.ui.TasksUiState
import com.nothomealone.tasks.ui.TasksViewModel
import com.nothomealone.tasks.ui.today.TasksTodayUiState
import com.nothomealone.tasks.ui.today.TasksTodayViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Clock
import kotlin.time.Instant

/** The view models of the Tasks screen and of Tasks on Today: today on the family's clock, and a ticked task kept in place. */
@OptIn(ExperimentalCoroutinesApi::class)
class TasksViewModelTest {
    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** 23:30 on Monday 21 December in London: already Tuesday 22 in Auckland. */
    private val clock =
        object : Clock {
            override fun now(): Instant = Instant.parse("2026-12-21T23:30:00Z")
        }

    private val tuesday = LocalDate(2026, 12, 22)

    private fun viewModel(
        repository: FakeTasksRepository,
        zone: String,
    ) = TasksViewModel(repository, FakeMembersRepository(TasksStates.members), flowOf(taskViewer()), flowOf(TimeZone.of(zone)), clock)

    private fun TasksViewModel.awaitState(test: (TasksUiState) -> Boolean): TasksUiState =
        runBlocking { withTimeout(5_000) { uiState.first(test) } }

    private fun loaded(state: TasksUiState): Boolean = state.today != null && state.tasks is LoadState.Content

    private fun TasksUiState.groups() =
        groupsOf((tasks as LoadState.Content).data.tasks).associate { group -> group.group to group.tasks.map { it.id } }

    private val tasks =
        listOf(
            task(id = "monday", dueDate = LocalDate(2026, 12, 21)),
            task(id = "tuesday", dueDate = tuesday),
            task(id = "sunday", dueDate = LocalDate(2026, 12, 27)),
            task(id = "later", dueDate = LocalDate(2026, 12, 28)),
            task(id = "none", dueDate = null),
        )

    @Test
    fun theGroupsFollowTheFamilysDayNotThePhones() {
        val inAuckland = viewModel(FakeTasksRepository(tasks), "Pacific/Auckland").awaitState(::loaded)

        assertEquals(tuesday, inAuckland.today)
        assertEquals(
            mapOf(
                DueGroup.Overdue to listOf("monday"),
                DueGroup.Today to listOf("tuesday"),
                DueGroup.ThisWeek to listOf("sunday"),
                DueGroup.Later to listOf("later"),
                DueGroup.NoDueDate to listOf("none"),
            ),
            inAuckland.groups(),
        )

        val inLondon = viewModel(FakeTasksRepository(tasks), "Europe/London").awaitState(::loaded)

        assertEquals(LocalDate(2026, 12, 21), inLondon.today)
        assertEquals(listOf("monday"), inLondon.groups()[DueGroup.Today])
    }

    @Test
    fun aTaskTickedStaysInPlaceDoneUntilItsSnackbarGoes() {
        val repository = FakeTasksRepository(tasks)
        val viewModel = viewModel(repository, "Europe/London")
        viewModel.awaitState { it.tasks is LoadState.Content }

        viewModel.actions.markDone(tasks[1])

        val ticked =
            viewModel.awaitState { state ->
                (state.tasks as LoadState.Content).data.tasks.any { it.id == "tuesday" && it.status == TaskStatus.Done }
            }
        assertEquals(listOf("monday", "tuesday", "sunday", "later", "none"), (ticked.tasks as LoadState.Content).data.tasks.map { it.id })

        val notice = runBlocking { withTimeout(5_000) { viewModel.actions.notices.first() } }
        viewModel.actions.settle(notice as TaskNotice.Done)

        viewModel.awaitState { state -> (state.tasks as LoadState.Content).data.tasks.none { it.id == "tuesday" } }
    }

    @Test
    fun completedLoadsItsNextPage() {
        val repository =
            FakeTasksRepository(
                listOf(task(id = "done", status = TaskStatus.Done)),
                moreCompleted = listOf(task(id = "older", status = TaskStatus.Done)),
            )
        val viewModel = viewModel(repository, "Europe/London")
        viewModel.onViewChange(TaskView.Completed)
        viewModel.awaitState { (it.tasks as? LoadState.Content)?.data?.hasMore == true }

        viewModel.loadMore()

        val loaded = viewModel.awaitState { (it.tasks as? LoadState.Content)?.data?.tasks?.size == 2 }
        assertEquals(LoadMore.Idle, loaded.loadMore)
        assertEquals(listOf<FakeTasksRepository.Call>(FakeTasksRepository.Call.LoadMoreCompleted), repository.calls)
    }

    @Test
    fun todaysCardListsTheMembersAndAnyonesTasksDueByTheFamilysToday() {
        val repository =
            FakeTasksRepository(
                listOf(
                    task(id = "mine", dueDate = tuesday),
                    task(id = "anyone", assigneeId = null, dueDate = LocalDate(2026, 12, 20)),
                    task(id = "olas", assigneeId = OTHER, dueDate = tuesday),
                    task(id = "tomorrow", dueDate = LocalDate(2026, 12, 23)),
                ),
            )
        val auckland = flowOf(TimeZone.of("Pacific/Auckland"))
        val card = TasksTodayViewModel(repository, FakeMembersRepository(TasksStates.members), flowOf(taskViewer()), auckland, clock)

        val state: TasksTodayUiState =
            runBlocking { withTimeout(5_000) { card.uiState.first { it.tasks is LoadState.Content && it.today != null } } }

        // Overdue first.
        assertEquals(listOf("anyone", "mine"), (state.tasks as LoadState.Content).data.map { it.id })
    }
}
