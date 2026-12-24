package com.nothomealone.tasks.ui.today

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.TodaySectionState
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.data.TasksRepository
import com.nothomealone.tasks.data.dueTodayOrOverdue
import com.nothomealone.tasks.ui.TaskActions
import com.nothomealone.tasks.ui.familyToday
import com.nothomealone.tasks.ui.form.addTitled
import com.nothomealone.tasks.ui.withJustTicked
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Clock

/**
 * The tasks of [viewer]'s member that are due today or overdue, given to them or to Anyone, out of the All view,
 * on the family's [today]: what Today lists and More's Tasks tile counts, as the web's card reads them.
 */
fun dueTodayOf(
    tasks: Flow<LoadState<List<Task>>>,
    viewer: Flow<TaskViewer>,
    today: Flow<LocalDate>,
): Flow<LoadState<List<Task>>> =
    combine(tasks, viewer.map { it.memberId }.distinctUntilChanged(), today) { loaded, memberId, day ->
        loaded.mapContent { if (memberId == null) emptyList() else dueTodayOrOverdue(it, memberId, day) }
    }

/**
 * Tasks' part of Today: the member's tasks due today or overdue, overdue first, as [dueTodayOf] picks
 * them, today on the family's clock. A task ticked here stays in place, struck through, while its snackbar
 * shows.
 */
class TasksTodayViewModel(
    private val repository: TasksRepository,
    membersRepository: MembersRepository,
    viewer: Flow<TaskViewer>,
    familyZone: Flow<TimeZone>,
    clock: Clock,
) : ViewModel() {
    private val viewerState = viewer.stateIn(viewModelScope, SharingStarted.Eagerly, TaskViewer.None)

    val actions: TaskActions = TaskActions(repository, viewerState, viewModelScope)

    val uiState: StateFlow<TasksTodayUiState> =
        familyToday(familyZone, clock)
            .let { today ->
                combine(
                    dueTodayOf(
                        // Picked as open, so a task ticked here keeps its place; drawn done below.
                        combine(repository.tasks(TaskView.All), actions.justTicked) { loaded, justTicked ->
                            val asOpen = justTicked.mapValues { it.value.copy(status = TaskStatus.Open) }
                            loaded.mapContent { list -> withJustTicked(list.tasks, asOpen) }
                        },
                        viewerState,
                        today,
                    ),
                    actions.justTicked,
                    today,
                    membersRepository.members.map { (it as? LoadState.Content)?.data.orEmpty().associateBy(Member::id) },
                    combine(viewerState, actions.marking, ::Pair),
                ) { due, justTicked, day, members, (current, marking) ->
                    TasksTodayUiState(
                        tasks = due.mapContent { it.map { task -> justTicked[task.id] ?: task } },
                        today = day,
                        members = members,
                        viewer = current,
                        marking = marking,
                    )
                }
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), TasksTodayUiState())

    /** Today's "Try again". */
    suspend fun refresh() = repository.refreshTasks(TaskView.All)

    /** Makes a task called [title] given to [memberId], the rest as the form starts it; it throws when it couldn't. */
    suspend fun addTask(
        title: String,
        memberId: String,
    ): Task = repository.addTitled(title, memberId)

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class TasksTodayUiState(
    val tasks: LoadState<List<Task>> = LoadState.Loading,
    /** Today in the family's zone; null until the clock is read. */
    val today: LocalDate? = null,
    val members: Map<String, Member> = emptyMap(),
    val viewer: TaskViewer = TaskViewer.None,
    /** The tasks being marked done or opened again, whose ticks wait. */
    val marking: Set<String> = emptySet(),
) {
    /** How the section stands on Today. */
    val sectionState: TodaySectionState
        get() =
            when (tasks) {
                is LoadState.Content -> loadedState(tasks)
                is LoadState.Error -> TodaySectionState.Failed
                LoadState.Loading -> TodaySectionState.Loading
            }

    private fun loadedState(loaded: LoadState.Content<List<Task>>): TodaySectionState =
        when {
            loaded.staleError != null -> TodaySectionState.Failed
            loaded.data.isEmpty() -> TodaySectionState.Empty
            else -> TodaySectionState.Shown
        }
}
