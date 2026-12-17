package com.nothomealone.tasks.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.tasks_task_mobile_done
import com.nothomealone.resources.tasks_task_next_copy_kept
import com.nothomealone.resources.tasks_task_next_copy_kept_body
import com.nothomealone.resources.tasks_task_next_copy_made
import com.nothomealone.resources.tasks_task_next_copy_made_due
import com.nothomealone.resources.tasks_toast_done_waiting
import com.nothomealone.resources.tasks_toast_undo
import com.nothomealone.tasks.data.MarkedDone
import com.nothomealone.tasks.data.NextTaskOutcome
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskPriority
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.data.TasksRepository
import com.nothomealone.text.ResourceText
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.rememberResourceEnvironment

/** A snackbar the task actions answer with (design 11.11). */
sealed interface TaskNotice {
    /**
     * [task] was marked done, as the server answered it: Undo while [offersUndo]. A repeating task made its next
     * copy, [nextCopy] once loaded, so the words can say when it is due.
     */
    data class Done(
        val task: Task,
        val offersUndo: Boolean,
        val madeNextCopy: Boolean = false,
        val nextCopy: Task? = null,
    ) : TaskNotice

    /** An undo kept the next copy, as someone had changed it: it stays on the list. */
    data object NextCopyKept : TaskNotice

    /** An action failed: the server refused it or couldn't be reached. */
    data class Failed(
        val cause: Exception,
    ) : TaskNotice
}

/**
 * Marking a task done and opening it again, as the list, a task's sheet and Today's card all do (designs 9.1,
 * 9.2, 3.1), like the web's use-task-actions.tsx: the tick shows at once, the server is asked in [scope], and the
 * outcome comes back as a [TaskNotice] for the screen's snackbar. A task marked done here stays in [justDone]
 * while its snackbar shows, so the open lists keep its row in place, struck through, until it goes (design 11.11).
 */
open class TaskActions(
    private val repository: TasksRepository,
    private val viewer: StateFlow<TaskViewer>,
    private val scope: CoroutineScope,
) {
    private val noticeChannel = Channel<TaskNotice>(Channel.BUFFERED)
    private val justDoneState = MutableStateFlow<Map<String, Task>>(emptyMap())

    val notices: Flow<TaskNotice> = noticeChannel.receiveAsFlow()

    /** The tasks marked done here whose snackbar still shows, by id, as done. */
    val justDone: StateFlow<Map<String, Task>> = justDoneState.asStateFlow()

    /** Ticks [task] at once and marks it done; a failure unticks it and says why. */
    fun markDone(task: Task) {
        if (task.id in justDoneState.value) return
        justDoneState.update { it + (task.id to task.copy(status = TaskStatus.Done, doneBy = viewer.value.memberId)) }
        scope.launch {
            try {
                val outcome = repository.markTaskDone(task.id)
                justDoneState.update { if (task.id in it) it + (task.id to outcome.task) else it }
                onMarkedDone(outcome)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                justDoneState.update { it - task.id }
                noticeChannel.send(TaskNotice.Failed(error))
            }
        }
    }

    /**
     * What follows a task marked done: by default the snackbar with Undo while the member may undo it, saying a
     * repeating task's next copy is on the list. The next Task's points and approval override it.
     */
    open suspend fun onMarkedDone(outcome: MarkedDone) {
        val nextCopy = outcome.nextTaskId?.let { nextCopyOf(it) }
        noticeChannel.send(
            TaskNotice.Done(
                task = outcome.task,
                offersUndo = viewer.value.mayUndoDone(outcome.task),
                madeNextCopy = outcome.nextTaskId != null,
                nextCopy = nextCopy,
            ),
        )
    }

    /** Opens [task] again; an undo that kept the next copy says so. */
    fun undoDone(task: Task) {
        justDoneState.update { it - task.id }
        scope.launch {
            try {
                val undone = repository.undoTaskDone(task.id)
                if (undone.nextTask == NextTaskOutcome.Kept) noticeChannel.send(TaskNotice.NextCopyKept)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                noticeChannel.send(TaskNotice.Failed(error))
            }
        }
    }

    /** [notice]'s snackbar went: its task leaves the open lists. */
    fun settle(notice: TaskNotice.Done) {
        justDoneState.update { it - notice.task.id }
    }

    /** The next copy, for its due date in the words; without it loaded in a moment, the words go without. */
    private suspend fun nextCopyOf(taskId: String): Task? =
        try {
            withTimeoutOrNull(NEXT_COPY_WAIT_MILLIS) {
                (repository.task(taskId).first { it !is LoadState.Loading } as? LoadState.Content)?.data
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            null
        }

    private companion object {
        const val NEXT_COPY_WAIT_MILLIS = 3_000L
    }
}

/**
 * The words of [notice]'s snackbar: "“Feed the cat” is done.", or that it waits for a Parent, then for a
 * repeating task "The next one is on the list. Due 24 Dec 2026."; an undo that kept the next copy, and why an
 * action failed, in the web's words.
 */
fun taskNoticeText(notice: TaskNotice): ResourceText =
    when (notice) {
        is TaskNotice.Done -> {
            val title = ResourceText.Plain(notice.task.title)
            val done =
                if (notice.task.status == TaskStatus.WaitingForApproval) {
                    ResourceText.Single(Res.string.tasks_toast_done_waiting, listOf(title))
                } else {
                    ResourceText.Single(Res.string.tasks_task_mobile_done, listOf(title))
                }
            if (notice.madeNextCopy) {
                val due = notice.nextCopy?.let(::dueText)
                val next =
                    if (due == null) {
                        ResourceText.Single(Res.string.tasks_task_next_copy_made)
                    } else {
                        ResourceText.Single(Res.string.tasks_task_next_copy_made_due, listOf(due))
                    }
                ResourceText.Joined(listOf(done, next), " ")
            } else {
                done
            }
        }

        TaskNotice.NextCopyKept -> {
            ResourceText.Joined(
                listOf(
                    ResourceText.Single(Res.string.tasks_task_next_copy_kept),
                    ResourceText.Single(Res.string.tasks_task_next_copy_kept_body),
                ),
                ". ",
            )
        }

        is TaskNotice.Failed -> {
            ResourceText.Single(actionErrorText(notice.cause))
        }
    }

/**
 * Shows each of [actions]' notices on [snackbar], one after another: a task marked done with Undo while it may
 * be undone, which opens it again. Once its snackbar goes, however it went, the task leaves the open lists.
 */
@Composable
fun TaskNotices(
    actions: TaskActions,
    snackbar: SnackbarHostState,
) {
    val environment = rememberResourceEnvironment()
    LaunchedEffect(actions, snackbar) {
        actions.notices.collect { notice ->
            launch {
                val text = taskNoticeText(notice).resolve(environment)
                if (notice !is TaskNotice.Done) {
                    snackbar.show(text)
                    return@launch
                }
                try {
                    val undoLabel = if (notice.offersUndo) getString(environment, Res.string.tasks_toast_undo) else null
                    if (snackbar.show(text, actionLabel = undoLabel) == SnackbarResult.ActionPerformed) actions.undoDone(notice.task)
                } finally {
                    actions.settle(notice)
                }
            }
        }
    }
}

/**
 * [tasks], an open view as the server listed it, with [justDone]'s tasks kept in it as done, those [belongs]
 * says are the view's: one still listed shows done in its place, one the list dropped goes back where the
 * server's order (due date, then priority, then when it was made) puts it.
 */
fun withJustDone(
    tasks: List<Task>,
    justDone: Map<String, Task>,
    belongs: (Task) -> Boolean = { true },
): List<Task> {
    if (justDone.isEmpty()) return tasks
    val listed = tasks.map { justDone[it.id] ?: it }
    val listedIds = listed.mapTo(HashSet()) { it.id }
    return justDone.values
        .filter { it.id !in listedIds && belongs(it) }
        .sortedWith(OPEN_ORDER)
        .fold(listed) { shown, task ->
            val at = shown.indexOfFirst { OPEN_ORDER.compare(it, task) > 0 }
            if (at < 0) shown + task else shown.subList(0, at) + task + shown.subList(at, shown.size)
        }
}

/** The order the server lists open tasks in (tasks 0009): by due date, no date last, then priority, then age. */
private val OPEN_ORDER: Comparator<Task> =
    compareBy<Task, LocalDate?>(nullsLast()) { it.dueDate }
        .thenBy(nullsFirst()) { it.dueTime }
        .thenBy { priorityRank(it.priority) }
        .thenBy { it.createdAt }

private fun priorityRank(priority: TaskPriority): Int =
    when (priority) {
        TaskPriority.High -> 0
        TaskPriority.Medium -> 1
        TaskPriority.Low -> 2
    }
