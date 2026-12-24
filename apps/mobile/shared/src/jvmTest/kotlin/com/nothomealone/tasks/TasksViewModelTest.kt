package com.nothomealone.tasks

import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.data.cache.LoadState
import com.nothomealone.live.FakeNetworkMonitor
import com.nothomealone.states.OfflineState
import com.nothomealone.tasks.FakeTasksRepository.Companion.LOADED_AT
import com.nothomealone.tasks.data.DueGroup
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskList
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.data.groupByDue
import com.nothomealone.tasks.ui.TaskNotice
import com.nothomealone.tasks.ui.TasksFilter
import com.nothomealone.tasks.ui.TasksUiState
import com.nothomealone.tasks.ui.TasksViewModel
import com.nothomealone.tasks.ui.today.TasksTodayUiState
import com.nothomealone.tasks.ui.today.TasksTodayViewModel
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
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

    private val online = OfflineState(FakeNetworkMonitor())
    private val tuesday = LocalDate(2026, 12, 22)

    private fun viewModel(
        repository: FakeTasksRepository,
        zone: String,
    ) = TasksViewModel(
        repository,
        FakeMembersRepository(TasksStates.members),
        flowOf(taskViewer()),
        flowOf(TimeZone.of(zone)),
        clock,
        online,
    )

    private fun TasksViewModel.awaitState(test: (TasksUiState) -> Boolean): TasksUiState =
        runBlocking { withTimeout(5_000) { uiState.first(test) } }

    private fun loaded(state: TasksUiState): Boolean = state.today != null && state.open is LoadState.Content

    private fun TasksUiState.groups() =
        groupByDue(openTasks, checkNotNull(today)).associate { group -> group.group to group.tasks.map { it.id } }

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
        viewModel.awaitState { it.open is LoadState.Content }

        viewModel.actions.markDone(tasks[1])

        val ticked =
            viewModel.awaitState { state -> state.openTasks.any { it.id == "tuesday" && it.status == TaskStatus.Done } }
        assertEquals(listOf("monday", "tuesday", "sunday", "later", "none"), ticked.openTasks.map { it.id })

        val notice = runBlocking { withTimeout(5_000) { viewModel.actions.notices.first() } }
        viewModel.actions.settle(notice as TaskNotice.Done)

        viewModel.awaitState { state -> state.openTasks.none { it.id == "tuesday" } }
    }

    @Test
    fun theOnlyTaskOpenedAgainNeverLeavesTheListWhileItLoads() {
        val only = tasks[1]
        val repository = FakeTasksRepository(listOf(only))
        val viewModel = viewModel(repository, "Europe/London")
        viewModel.awaitState { it.open is LoadState.Content }
        viewModel.actions.markDone(only)
        val done = viewModel.awaitState { state -> state.openTasks.any { it.status == TaskStatus.Done } }.openTasks.single()
        val shown = mutableListOf<List<TaskStatus>>()
        val watching =
            CoroutineScope(
                Dispatchers.Unconfined,
            ).launch { viewModel.uiState.collect { shown += it.openTasks.map(Task::status) } }

        // The server answers the undo, but the list it loads with the task in it takes a while.
        val loaded = CompletableDeferred<Unit>()
        repository.refreshAnswer = loaded
        repository.viewStates.value = mapOf(TaskView.All to LoadState.Content(TaskList(emptyList(), hasMore = false), LOADED_AT))
        viewModel.actions.undoDone(done)
        viewModel.awaitState { state -> state.marking.isEmpty() && state.openTasks.any { it.status == TaskStatus.Open } }
        repository.viewStates.value = emptyMap()
        loaded.complete(Unit)
        runBlocking { withTimeout(5_000) { viewModel.actions.justTicked.first { it.isEmpty() } } }
        watching.cancel()

        assertEquals(listOf(listOf(TaskStatus.Done), listOf(TaskStatus.Open)), shown.distinct())
    }

    @Test
    fun yoursHoldsWhatTheMemberMayFinishAndWhatTheyDidThatWaits() {
        val waiting = TaskStatus.WaitingForApproval
        val state =
            TasksStates.state(
                filter = TasksFilter.Waiting,
                tasks =
                    listOf(
                        task(id = "mine"),
                        task(id = "anyone", assigneeId = null),
                        task(id = "olas", assigneeId = OTHER),
                        task(id = "iDidIt", assigneeId = null, status = waiting, doneBy = ME),
                        task(id = "olaDidIt", assigneeId = null, status = waiting, doneBy = OTHER),
                    ),
                viewer = taskViewer(),
            )

        assertEquals(listOf("mine", "anyone", "iDidIt"), state.yours.map { it.id })
        // What waits for approval is only a Parent's to pick.
        assertEquals(TasksFilter.Yours, state.filter)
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
