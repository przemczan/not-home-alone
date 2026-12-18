package com.nothomealone.tasks.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.MemberRole
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskGroup
import com.nothomealone.tasks.data.TaskList
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.data.TasksRepository
import com.nothomealone.tasks.data.groupByDue
import com.nothomealone.time.todayIn
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Clock

/**
 * Today in the family's [zone], as the zone is now, again at each of the family's midnights: the tasks are due on
 * the family's wall clock (docs/tasks/spec.md), so the list's groups and Today's card move on with it.
 */
@OptIn(ExperimentalCoroutinesApi::class)
fun familyToday(
    zone: Flow<TimeZone>,
    clock: Clock,
): Flow<LocalDate> = zone.distinctUntilChanged().flatMapLatest { todayIn(it, clock) }

/**
 * The Tasks screen (design 9.1): the view picked, its tasks, today in the family's zone, the members the rows
 * name, and the member's [TaskViewer]. The open views keep a task ticked here in place, struck through, while
 * its snackbar shows ([TaskActions.justDone]); Completed loads its older pages as the list scrolls to its end.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class TasksViewModel(
    private val repository: TasksRepository,
    membersRepository: MembersRepository,
    viewer: Flow<TaskViewer>,
    familyZone: Flow<TimeZone>,
    clock: Clock,
) : ViewModel() {
    private val viewerState: StateFlow<TaskViewer> = viewer.stateIn(viewModelScope, SharingStarted.Eagerly, TaskViewer.None)
    private val view = MutableStateFlow(TaskView.Mine)
    private val loadingMore = MutableStateFlow(LoadMore.Idle)
    private val waitingOnly = MutableStateFlow(false)

    /** Ticking and undoing, for the list and the task's sheet over it, with the screen's snackbar. */
    val actions: TaskActions = TaskActions(repository, viewerState, viewModelScope)

    private val shownTasks: Flow<Pair<TaskView, LoadState<TaskList>>> =
        view.flatMapLatest { picked ->
            combine(repository.tasks(picked), actions.justDone, viewerState) { tasks, justDone, current ->
                picked to
                    tasks.mapContent { list ->
                        if (picked == TaskView.Completed) {
                            list
                        } else {
                            // My tasks keeps only the member's own, as the server lists it.
                            list.copy(
                                tasks =
                                    withJustDone(list.tasks, justDone) {
                                        picked == TaskView.All || it.assigneeId == current.memberId
                                    },
                            )
                        }
                    }
            }
        }

    val uiState: StateFlow<TasksUiState> =
        combine(
            shownTasks,
            combine(familyZone, familyToday(familyZone, clock).map<LocalDate, LocalDate?> { it }.onStart { emit(null) }, ::Pair),
            membersRepository.members.map { (it as? LoadState.Content)?.data.orEmpty().associateBy(Member::id) },
            combine(viewerState, actions.marking, ::Pair),
            combine(loadingMore, waitingOnly, actions.deciding, ::Triple),
        ) { (picked, tasks), (zone, today), members, (current, marking), (more, waiting, deciding) ->
            TasksUiState(
                view = picked,
                tasks = tasks,
                today = today,
                zone = zone,
                members = members,
                viewer = current,
                loadMore = more,
                waitingOnly = waiting,
                marking = marking,
                deciding = deciding,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), TasksUiState())

    fun onViewChange(picked: TaskView) {
        view.value = picked
        loadingMore.value = LoadMore.Idle
    }

    /** A Parent's All view shows every task, or only those waiting for their approval (design 9.4). */
    fun onWaitingOnlyChange(only: Boolean) {
        waitingOnly.value = only
    }

    /** Pull to refresh and "Try again": the view shown. */
    suspend fun refresh() = repository.refreshTasks(view.value)

    /** Completed's next page, once at a time; a failure says so at the list's end, where it is tried again. */
    fun loadMore() {
        if (loadingMore.value == LoadMore.Loading) return
        loadingMore.value = LoadMore.Loading
        viewModelScope.launch {
            loadingMore.value =
                try {
                    repository.loadMoreCompleted()
                    LoadMore.Idle
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    LoadMore.Failed
                }
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** How Completed's next page stands. */
enum class LoadMore { Idle, Loading, Failed }

data class TasksUiState(
    val view: TaskView = TaskView.Mine,
    val tasks: LoadState<TaskList> = LoadState.Loading,
    /** Today in the family's zone; null until the clock is read. */
    val today: LocalDate? = null,
    /** The family's time zone, which says when a waiting task was marked done. */
    val zone: TimeZone = TimeZone.UTC,
    val members: Map<String, Member> = emptyMap(),
    val viewer: TaskViewer = TaskViewer.None,
    val loadMore: LoadMore = LoadMore.Idle,
    /** Whether a Parent picked "Waiting for approval" on All; it holds only where [filtersWaiting]. */
    val waitingOnly: Boolean = false,
    /** The tasks being marked done or opened again, whose ticks wait. */
    val marking: Set<String> = emptySet(),
    /** The tasks being approved or sent back, whose buttons wait. */
    val deciding: Set<String> = emptySet(),
) {
    /** A Parent's All view, which filters the tasks waiting for their approval (design 9.4). */
    val filtersWaiting: Boolean get() = view == TaskView.All && viewer.mayFilterWaiting

    /** The All view filtered to the tasks waiting for approval, each shown as a card. */
    val showsWaiting: Boolean get() = filtersWaiting && waitingOnly

    /** A Child's My tasks while Rewards is on: taller rows, the points large enough to read at a glance (design 9.7). */
    val tallRows: Boolean get() = view == TaskView.Mine && viewer.role == MemberRole.Child && viewer.showsPoints

    /** An open view's [tasks] under their due groups, empty ones left out; Completed has none, nor a list before today is read. */
    fun groupsOf(tasks: List<Task>): List<TaskGroup<Task>> =
        if (today == null || view == TaskView.Completed) emptyList() else groupByDue(tasks, today)
}
