package com.nothomealone.tasks.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.MemberRole
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.states.OfflineState
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskList
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.data.TasksRepository
import com.nothomealone.tasks.data.waitingForApproval
import com.nothomealone.tasks.ui.form.addTitled
import com.nothomealone.time.todayIn
import com.nothomealone.ui.components.LoadMore
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Clock

/**
 * Today in the family's [zone], as the zone is now, again at each of the family's midnights: the tasks are due on
 * the family's wall clock (docs/tasks/spec.md), so the list's groups and Today move on with it.
 */
@OptIn(ExperimentalCoroutinesApi::class)
fun familyToday(
    zone: Flow<TimeZone>,
    clock: Clock,
): Flow<LocalDate> = zone.distinctUntilChanged().flatMapLatest { todayIn(it, clock) }

/** Which tasks the screen lists. */
enum class TasksFilter {
    /** The open tasks the member may finish: those given to them or to anyone. A Parent's also hold what waits for them. */
    Yours,

    /** Every open or waiting task the member sees. */
    Everyone,

    /** A Parent's: the tasks waiting for their approval. */
    Waiting,

    /** The done ones, newest first, which load page by page. */
    Done,
}

/** What came of a title typed on the screen. */
sealed interface TitleAdded {
    data class Added(
        val task: Task,
    ) : TitleAdded

    /** It wasn't added: [title] goes back to the field. */
    data class Failed(
        val title: String,
    ) : TitleAdded
}

/**
 * The Tasks screen: the filter picked, the open tasks, whichever the filter, as finding and what waits for a Parent read
 * them all, and the done ones once picked. A task ticked here keeps its place, struck through, while its snackbar shows
 * ([TaskActions.justTicked]).
 */
@OptIn(ExperimentalCoroutinesApi::class)
class TasksViewModel(
    private val repository: TasksRepository,
    membersRepository: MembersRepository,
    viewer: Flow<TaskViewer>,
    familyZone: Flow<TimeZone>,
    clock: Clock,
    offlineState: OfflineState,
) : ViewModel() {
    private val viewerState: StateFlow<TaskViewer> = viewer.stateIn(viewModelScope, SharingStarted.Eagerly, TaskViewer.None)
    private val filter = MutableStateFlow(TasksFilter.Yours)
    private val loadingMore = MutableStateFlow(LoadMore.Idle)
    private val titlesAddedChannel = Channel<TitleAdded>(Channel.BUFFERED)

    /** Ticking, approving and undoing, for the list and the panels over it, with the screen's snackbar. */
    val actions: TaskActions = TaskActions(repository, viewerState, viewModelScope)

    /** What came of each title typed. */
    val titlesAdded: Flow<TitleAdded> = titlesAddedChannel.receiveAsFlow()

    private val open: Flow<LoadState<TaskList>> =
        combine(repository.tasks(TaskView.All), actions.justTicked) { loaded, justTicked ->
            loaded.mapContent { it.copy(tasks = withJustTicked(it.tasks, justTicked)) }
        }

    private val done: Flow<LoadState<TaskList>> =
        filter.map { it == TasksFilter.Done }.distinctUntilChanged().flatMapLatest { picked ->
            if (picked) repository.tasks(TaskView.Completed) else flowOf(LoadState.Loading)
        }

    val uiState: StateFlow<TasksUiState> =
        combine(
            combine(filter, open, done, ::Triple),
            combine(familyZone, familyToday(familyZone, clock).map<LocalDate, LocalDate?> { it }.onStart { emit(null) }, ::Pair),
            membersRepository.members.map { (it as? LoadState.Content)?.data.orEmpty().associateBy(Member::id) },
            combine(viewerState, actions.marking, actions.deciding, ::Triple),
            combine(loadingMore, offlineState.offline.map { it != null }, ::Pair),
        ) { (picked, open, done), (zone, today), members, (current, marking, deciding), (more, offline) ->
            TasksUiState(
                picked = picked,
                open = open,
                done = done,
                today = today,
                zone = zone,
                members = members,
                viewer = current,
                loadMore = more,
                marking = marking,
                deciding = deciding,
                offline = offline,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), TasksUiState())

    fun onFilterChange(picked: TasksFilter) {
        filter.value = picked
        loadingMore.value = LoadMore.Idle
    }

    /** Pull to refresh and "Try again": what the screen lists. */
    suspend fun refresh() = repository.refreshTasks(if (filter.value == TasksFilter.Done) TaskView.Completed else TaskView.All)

    /** The done tasks' next page, once at a time; a failure says so at the list's end, where it is tried again. */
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

    /** Makes a task called [title] for the member themselves; [titlesAdded] says what came of it. */
    fun addTask(title: String) {
        val memberId = viewerState.value.memberId ?: return
        viewModelScope.launch {
            val outcome =
                try {
                    TitleAdded.Added(repository.addTitled(title, memberId))
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    TitleAdded.Failed(title)
                }
            titlesAddedChannel.send(outcome)
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class TasksUiState(
    /** The filter as picked; [filter] is the one that holds. */
    val picked: TasksFilter = TasksFilter.Yours,
    /** Every open and waiting task the member sees, whichever the filter. */
    val open: LoadState<TaskList> = LoadState.Loading,
    /** The done tasks, loaded while [TasksFilter.Done] is picked. */
    val done: LoadState<TaskList> = LoadState.Loading,
    /** Today in the family's zone; null until the clock is read. */
    val today: LocalDate? = null,
    /** The family's time zone, which says when a task was marked done. */
    val zone: TimeZone = TimeZone.UTC,
    val members: Map<String, Member> = emptyMap(),
    val viewer: TaskViewer = TaskViewer.None,
    val loadMore: LoadMore = LoadMore.Idle,
    /** The tasks being marked done or opened again, whose ticks wait. */
    val marking: Set<String> = emptySet(),
    /** The tasks being approved or sent back, whose circles show ticked. */
    val deciding: Set<String> = emptySet(),
    val offline: Boolean = false,
) {
    /** Whether the member approves what a Child marked done. */
    val approves: Boolean get() = viewer.mayFilterWaiting

    /** What waits is only a Parent's to pick. */
    val filter: TasksFilter get() = if (picked == TasksFilter.Waiting && !approves) TasksFilter.Yours else picked

    /** The list the filter reads. */
    val loaded: LoadState<TaskList> get() = if (filter == TasksFilter.Done) done else open

    val openTasks: List<Task> get() = (open as? LoadState.Content)?.data?.tasks.orEmpty()

    /** The done tasks loaded so far. */
    val doneTasks: List<Task> get() = (done as? LoadState.Content)?.data?.tasks.orEmpty()

    /** Every task waiting for a Parent. */
    val waiting: List<Task> get() = waitingForApproval(openTasks)

    /** The member's own: given to them or to anyone, or done by them and waiting. */
    val yours: List<Task>
        get() =
            openTasks.filter {
                it.assigneeId == viewer.memberId ||
                    if (it.status == TaskStatus.Open) it.assigneeId == null else it.doneBy == viewer.memberId
            }

    /** A Child's own tasks say their points large at the row's end, as those are what they earn. */
    val pointsFirst: Boolean get() = filter == TasksFilter.Yours && viewer.role == MemberRole.Child && viewer.showsPoints
}
