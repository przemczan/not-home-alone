package com.nothomealone.tasks.ui.today

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.data.TasksRepository
import com.nothomealone.tasks.data.dueTodayOrOverdue
import com.nothomealone.tasks.ui.TaskActions
import com.nothomealone.tasks.ui.familyToday
import com.nothomealone.tasks.ui.withJustDone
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

/** How many tasks Today's card lists; the rest are counted in its "N more". */
const val TODAY_CARD_SHOWN_TASKS = 5

/**
 * The tasks of [viewer]'s member that are due today or overdue, given to them or to Anyone, out of the All view,
 * on the family's [today]: what Today's card lists and More's Tasks row counts, as the web's card reads them.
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
 * Tasks' card on Today (design 3.1): the member's tasks due today or overdue, overdue first, as [dueTodayOf] picks
 * them, today on the family's clock. A task ticked here stays on the card, struck through, while its snackbar
 * shows (design 11.11).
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
                        combine(repository.tasks(TaskView.All), actions.justDone) { loaded, justDone ->
                            val asOpen = justDone.mapValues { it.value.copy(status = TaskStatus.Open) }
                            loaded.mapContent { list -> withJustDone(list.tasks, asOpen) }
                        },
                        viewerState,
                        today,
                    ),
                    actions.justDone,
                    today,
                    membersRepository.members.map { (it as? LoadState.Content)?.data.orEmpty().associateBy(Member::id) },
                    combine(viewerState, actions.marking, ::Pair),
                ) { due, justDone, day, members, (current, marking) ->
                    TasksTodayUiState(
                        tasks = due.mapContent { it.map { task -> justDone[task.id] ?: task } },
                        today = day,
                        members = members,
                        viewer = current,
                        marking = marking,
                    )
                }
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), TasksTodayUiState())

    /** Whether the card has anything to show, as [TasksTodayUiState.hasContent] says. */
    val hasContent: StateFlow<Boolean?> =
        uiState.map { it.hasContent }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), null)

    /** "Try again" on the card. */
    suspend fun refresh() = repository.refreshTasks(TaskView.All)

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
    /** Whether the card shows: with a task due or the error it couldn't load with; null while loading. */
    val hasContent: Boolean?
        get() =
            when (tasks) {
                is LoadState.Content -> tasks.data.isNotEmpty()
                is LoadState.Error -> true
                else -> null
            }
}
