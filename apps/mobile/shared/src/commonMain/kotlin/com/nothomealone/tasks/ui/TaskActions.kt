package com.nothomealone.tasks.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import com.nothomealone.auth.MemberRole
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.tasks_task_mobile_done
import com.nothomealone.resources.tasks_task_next_copy_kept
import com.nothomealone.resources.tasks_task_next_copy_kept_body
import com.nothomealone.resources.tasks_task_next_copy_made
import com.nothomealone.resources.tasks_task_next_copy_made_due
import com.nothomealone.resources.tasks_toast_added
import com.nothomealone.resources.tasks_toast_approved_no_points
import com.nothomealone.resources.tasks_toast_done_waiting
import com.nothomealone.resources.tasks_toast_mobile_approved
import com.nothomealone.resources.tasks_toast_mobile_approved_all
import com.nothomealone.resources.tasks_toast_sent_back
import com.nothomealone.resources.tasks_toast_undo
import com.nothomealone.tasks.data.MarkedDone
import com.nothomealone.tasks.data.NextTaskOutcome
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskPriority
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.data.TasksRepository
import com.nothomealone.text.ResourceText
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.async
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

/** A snackbar the task actions answer with. */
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

    /**
     * A Child marked [task] done, one with points, while Rewards is on: the Done! panel says what they
     * earned, or that the points wait for a Parent, with Undo while [offersUndo]. It shows instead of [Done]'s
     * snackbar.
     */
    data class WellDone(
        val task: Task,
        val offersUndo: Boolean,
    ) : TaskNotice

    /**
     * A Parent approved [task], as the server answered it: "Approved" with its points and whose they are while
     * [showsPoints], with Undo while [offersUndo], which takes the points back.
     */
    data class Approved(
        val task: Task,
        val showsPoints: Boolean,
        val offersUndo: Boolean,
    ) : TaskNotice

    /** A Parent approved [tasks] at once: how many, with Undo for the [undoable] ones, which opens each again. */
    data class ApprovedAll(
        val tasks: List<Task>,
        val undoable: List<Task>,
    ) : TaskNotice

    /** A Parent sent [task] back, open again with their reason. */
    data class SentBack(
        val task: Task,
    ) : TaskNotice

    /** [task] was made with the form opened over Today. */
    data class Added(
        val task: Task,
    ) : TaskNotice

    /** An undo kept the next copy, as someone had changed it: it stays on the list. */
    data object NextCopyKept : TaskNotice

    /**
     * An action failed: the server refused it or couldn't be reached. An undo of [stillDone], which the open lists still
     * showed, leaves it there as done until this notice goes.
     */
    data class Failed(
        val cause: Exception,
        val stillDone: Task? = null,
    ) : TaskNotice
}

/**
 * Marking a task done and opening it again, as the list, a task's panel and Today all do, and a Parent's Approve and
 * Send back, like the web's use-task-actions.tsx: the tick shows at once, the server is asked in [scope], and the
 * outcome comes back as a [TaskNotice] for the screen's snackbar, or
 * a Child's Done! panel. A task marked done here stays in [justTicked] while its snackbar or panel shows, so the open
 * lists keep its row in place, struck through, until it goes. One opened again stays there too, as open, until they
 * loaded again with it. A task being marked done or opened
 * again is in [marking] until the server answers, so its tick waits rather than race it, as the web's does. A
 * task being sent back is in [deciding] until the server answers, and one being approved until the open lists loaded
 * again without it, so its circle never shows unticked in between.
 */
class TaskActions(
    private val repository: TasksRepository,
    private val viewer: StateFlow<TaskViewer>,
    private val scope: CoroutineScope,
) {
    private val noticeChannel = Channel<TaskNotice>(Channel.BUFFERED)
    private val justTickedState = MutableStateFlow<Map<String, Task>>(emptyMap())
    private val markingState = MutableStateFlow<Set<String>>(emptySet())
    private val decidingState = MutableStateFlow<Set<String>>(emptySet())

    val notices: Flow<TaskNotice> = noticeChannel.receiveAsFlow()

    /** The tasks ticked here that the open lists may lack, by id: done while their snackbar shows, or open until the lists have them. */
    val justTicked: StateFlow<Map<String, Task>> = justTickedState.asStateFlow()

    /** The ids of the tasks being marked done or opened again here, while the server hasn't answered: their ticks wait. */
    val marking: StateFlow<Set<String>> = markingState.asStateFlow()

    /** The ids of the tasks a Parent is approving or sending back here, until that is done: their circles wait. */
    val deciding: StateFlow<Set<String>> = decidingState.asStateFlow()

    /** Ticks [task] at once and marks it done; a failure unticks it and says why. */
    fun markDone(task: Task) {
        if (justTickedState.value[task.id].isDone() || !startMarking(task)) return
        val ticked =
            task.copy(status = TaskStatus.Done, doneBy = viewer.value.memberId, madeThrough = task.madeThrough.changedDirectly())
        justTickedState.update { it + (task.id to ticked) }
        scope.launch {
            try {
                val outcome = whileMarking(task) { repository.markTaskDone(task.id) }
                justTickedState.update { if (task.id in it) it + (task.id to outcome.task) else it }
                onMarkedDone(outcome)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                justTickedState.update { it - task.id }
                noticeChannel.send(TaskNotice.Failed(error))
            }
        }
    }

    /**
     * What follows a task marked done: the snackbar with Undo while the member may undo it, saying a repeating
     * task's next copy is on the list; for a Child's task with points while Rewards is on, the Done! panel instead.
     */
    private suspend fun onMarkedDone(outcome: MarkedDone) {
        val current = viewer.value
        if (current.role == MemberRole.Child && current.showsPoints && outcome.task.points > 0) {
            noticeChannel.send(TaskNotice.WellDone(outcome.task, offersUndo = current.mayUndoDone(outcome.task)))
            return
        }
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

    /**
     * Opens [task] again, unless it is still being marked done or opened again; an undo that kept the next copy says so.
     * It shows open at once, and in [justTicked] until the open lists loaded again with it, so it never leaves them
     * meanwhile. A failure shows it as it was and says why.
     */
    fun undoDone(task: Task) {
        if (!startMarking(task)) return
        val before = justTickedState.value[task.id]
        val opened =
            task.copy(status = TaskStatus.Open, doneBy = null, doneAt = null, madeThrough = task.madeThrough.changedDirectly())
        justTickedState.update { it + (task.id to opened) }
        scope.launch {
            val undone =
                try {
                    whileMarking(task) { repository.undoTaskDone(task.id) }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: Exception) {
                    replaceTicked(opened, before)
                    noticeChannel.send(TaskNotice.Failed(error, stillDone = before))
                    return@launch
                }
            replaceTicked(opened, undone.task)
            if (undone.nextTask == NextTaskOutcome.Kept) noticeChannel.send(TaskNotice.NextCopyKept)
            repository.refreshTasks(TaskView.All)
            // After a failed load the list is still the one without it.
            repository.tasks(TaskView.All).first { it is LoadState.Content && it.staleError == null }
            replaceTicked(undone.task, null)
        }
    }

    /** Shows [next] in the place of [shown], or nothing for null, unless the task was ticked again since. */
    private fun replaceTicked(
        shown: Task,
        next: Task?,
    ) = justTickedState.update {
        when {
            it[shown.id] != shown -> it
            next == null -> it - shown.id
            else -> it + (shown.id to next)
        }
    }

    private fun Task?.isDone(): Boolean = this != null && status != TaskStatus.Open

    private fun startMarking(task: Task): Boolean {
        if (task.id in markingState.value) return false
        markingState.update { it + task.id }
        return true
    }

    /** Asks the server with [send], [task] in [marking] until it answers. */
    private inline fun <T> whileMarking(
        task: Task,
        send: () -> T,
    ): T =
        try {
            send()
        } finally {
            markingState.update { it - task.id }
        }

    /** Says [task] was added, once the form that made it is gone. */
    fun sayAdded(task: Task) {
        noticeChannel.trySend(TaskNotice.Added(task))
    }

    /** [notice]'s snackbar went: its task leaves the open lists. */
    fun settle(notice: TaskNotice.Done) = settle(notice.task)

    /** [task]'s snackbar or Done! panel went: it leaves the open lists, unless it was opened again. */
    fun settle(task: Task) {
        justTickedState.update { if (it[task.id].isDone()) it - task.id else it }
    }

    /**
     * Approves [task], waiting for approval, and says so with its points while Rewards is on. Another Parent
     * having decided first, it says the task changed and the lists load again, to show it as it now is.
     */
    fun approve(task: Task) {
        if (!startDeciding(task)) return
        scope.launch {
            try {
                noticeChannel.send(approvedNotice(repository.approveTask(task.id)))
                repository.refreshTasks(TaskView.All)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                failed(task, error)
            } finally {
                decidingState.update { it - task.id }
            }
        }
    }

    private fun approvedNotice(approved: Task): TaskNotice {
        val current = viewer.value
        return TaskNotice.Approved(approved, showsPoints = current.showsPoints, offersUndo = current.mayUndoDone(approved))
    }

    /**
     * Approves [tasks] one after another and says it once, with one Undo for them all. One the server refuses doesn't
     * stop the others, but a server that can't be reached does. What failed is said once, after what was approved.
     */
    fun approveAll(tasks: List<Task>) {
        val deciding = tasks.filter(::startDeciding)
        if (deciding.isEmpty()) return
        scope.launch {
            val approved = mutableListOf<Task>()
            val refused = mutableListOf<Pair<Task, Exception>>()
            try {
                for (task in deciding) {
                    try {
                        approved += repository.approveTask(task.id)
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (error: Exception) {
                        refused += task to error
                        if (error !is ApiProblemException) break
                    }
                }
                when (approved.size) {
                    0 -> Unit
                    1 -> noticeChannel.send(approvedNotice(approved.single()))
                    else -> noticeChannel.send(TaskNotice.ApprovedAll(approved, undoable = approved.filter(viewer.value::mayUndoDone)))
                }
                // One that another Parent decided on first loads the lists again, so it goes before any other failure.
                (refused.firstOrNull { it.second.isStateChanged() } ?: refused.firstOrNull())?.let { (task, error) -> failed(task, error) }
                if (approved.isNotEmpty()) repository.refreshTasks(TaskView.All)
            } finally {
                decidingState.update { ids -> ids - deciding.map(Task::id).toSet() }
            }
        }
    }

    /**
     * Sends [task] back, open again with [reason] trimmed, and says so. It answers [SendBackOutcome.Done] once the
     * Send back panel may close: sent, or another Parent decided first, which is said, and the lists load again. Any
     * other failure it answers as [SendBackOutcome.Failed], with why, for the panel to say and stay open.
     */
    suspend fun sendBack(
        task: Task,
        reason: String,
    ): SendBackOutcome {
        if (!startDeciding(task)) return SendBackOutcome.Busy
        // In the actions' own scope, so closing the panel meanwhile doesn't stop it.
        return scope
            .async {
                try {
                    repository.sendBackTask(task.id, reason.trim())
                    noticeChannel.send(TaskNotice.SentBack(task))
                    SendBackOutcome.Done
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: Exception) {
                    if (error.isStateChanged()) {
                        failed(task, error)
                        SendBackOutcome.Done
                    } else {
                        SendBackOutcome.Failed(error)
                    }
                } finally {
                    decidingState.update { it - task.id }
                }
            }.await()
    }

    private fun startDeciding(task: Task): Boolean {
        if (task.id in decidingState.value) return false
        decidingState.update { it + task.id }
        return true
    }

    /** Says why deciding on [task] failed; another Parent having decided first, the lists and the task load again. */
    private suspend fun failed(
        task: Task,
        error: Exception,
    ) {
        noticeChannel.send(TaskNotice.Failed(error))
        if (!error.isStateChanged()) return
        try {
            repository.refreshTasks(TaskView.All)
            repository.refreshTask(task.id)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // The lists show what they had; the next load corrects them.
        }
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

/** How a Send back went, for its panel. */
sealed interface SendBackOutcome {
    /** Sent, or decided elsewhere first: the panel closes. */
    data object Done : SendBackOutcome

    /** Already being decided here: nothing is sent again. */
    data object Busy : SendBackOutcome

    /** The server refused it or couldn't be reached: the panel says why and stays open. */
    data class Failed(
        val cause: Exception,
    ) : SendBackOutcome
}

/**
 * The words of [notice]'s snackbar: "“Feed the cat” is done", or that it waits for a Parent, then for a
 * repeating task "The next one is on the list. Due 24 Dec 2026."; an undo that kept the next copy, and why an
 * action failed, in the web's words. An approval says "Approved: 10 points for Ola" while
 * it [TaskNotice.Approved.showsPoints] and [memberName] knows whose they are; a Done! panel's words are its own.
 */
fun taskNoticeText(
    notice: TaskNotice,
    memberName: (String) -> String? = { null },
): ResourceText =
    when (notice) {
        is TaskNotice.Done -> {
            val title = ResourceText.Plain(notice.task.title)
            val waits = notice.task.status == TaskStatus.WaitingForApproval
            val done =
                if (waits) {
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
                // Alone in a snackbar "“Feed the cat” is done" has no full stop, unlike the words of one that waits.
                ResourceText.Joined(listOf(done, next), if (waits) " " else ". ")
            } else {
                done
            }
        }

        is TaskNotice.WellDone -> {
            ResourceText.Single(Res.string.tasks_task_mobile_done, listOf(ResourceText.Plain(notice.task.title)))
        }

        is TaskNotice.Approved -> {
            val title = ResourceText.Plain(notice.task.title)
            val earner = notice.task.pointsMemberId?.let(memberName)
            val points = notice.task.pointsAdded
            if (notice.showsPoints && points > 0 && earner != null) {
                ResourceText.Plural(
                    Res.plurals.tasks_toast_mobile_approved,
                    points,
                    listOf(ResourceText.Plain(points.toString()), ResourceText.Plain(earner)),
                )
            } else {
                ResourceText.Single(Res.string.tasks_toast_approved_no_points, listOf(title))
            }
        }

        is TaskNotice.ApprovedAll -> {
            val count = notice.tasks.size
            ResourceText.Plural(Res.plurals.tasks_toast_mobile_approved_all, count, listOf(ResourceText.Plain(count.toString())))
        }

        is TaskNotice.SentBack -> {
            ResourceText.Single(Res.string.tasks_toast_sent_back, listOf(ResourceText.Plain(notice.task.title)))
        }

        is TaskNotice.Added -> {
            ResourceText.Single(Res.string.tasks_toast_added, listOf(ResourceText.Plain(notice.task.title)))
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
 * Shows each of [actions]' notices on [snackbar], one after another: a task marked done, or approved, with Undo
 * while it may be undone, which opens it again. Once its snackbar goes, however it went, the task leaves the open
 * lists. A Child's task with points opens the Done! panel instead ([wellDonePanel]), through [wellDone], after a short
 * haptic tick. [members] name whose points an approval added.
 */
@Composable
fun TaskNotices(
    actions: TaskActions,
    snackbar: SnackbarHostState,
    wellDone: WellDoneState,
    members: Map<String, Member> = emptyMap(),
) {
    val environment = rememberResourceEnvironment()
    val haptics = LocalHapticFeedback.current
    val currentMembers by rememberUpdatedState(members)
    LaunchedEffect(actions, snackbar) {
        actions.notices.collect { notice ->
            if (notice is TaskNotice.WellDone) {
                haptics.performHapticFeedback(HapticFeedbackType.Confirm)
                wellDone.shown?.let { actions.settle(it.task) }
                wellDone.shown = notice
                return@collect
            }
            launch {
                val text = taskNoticeText(notice) { currentMembers[it]?.displayName }.resolve(environment)
                val undone =
                    when (notice) {
                        is TaskNotice.Done -> listOf(notice.task).filter { notice.offersUndo }
                        is TaskNotice.Approved -> listOf(notice.task).filter { notice.offersUndo }
                        is TaskNotice.ApprovedAll -> notice.undoable
                        else -> emptyList()
                    }
                try {
                    val undoLabel = if (undone.isEmpty()) null else getString(environment, Res.string.tasks_toast_undo)
                    if (snackbar.show(text, actionLabel = undoLabel) == SnackbarResult.ActionPerformed) {
                        undone.forEach(actions::undoDone)
                    }
                } finally {
                    when (notice) {
                        is TaskNotice.Done -> actions.settle(notice)
                        is TaskNotice.Failed -> notice.stillDone?.let(actions::settle)
                        else -> Unit
                    }
                }
            }
        }
    }
    // The screen is left with the panel open: its task may leave the lists.
    DisposableEffect(actions, wellDone) { onDispose { wellDone.shown?.let { actions.settle(it.task) } } }
}

/**
 * Whether [task]'s tick marks it done, or opens a done one again, for this member: not while it is in
 * [TaskActions.marking], [marking] here, so a quick untick can't race the server's answer.
 */
fun TaskViewer.mayTick(
    task: Task,
    marking: Set<String>,
): Boolean = task.id !in marking && if (task.status == TaskStatus.Open) mayMarkDone(task) else mayUndoDone(task)

/**
 * [tasks], an open view as the server listed it, with [justTicked]'s tasks kept in it as they stand there, those
 * [belongs] says are the view's: one still listed shows so in its place, one the list lacks goes where the
 * server's order (due date, then priority, then when it was made) puts it.
 */
fun withJustTicked(
    tasks: List<Task>,
    justTicked: Map<String, Task>,
    belongs: (Task) -> Boolean = { true },
): List<Task> {
    if (justTicked.isEmpty()) return tasks
    val listed = tasks.map { justTicked[it.id] ?: it }
    val listedIds = listed.mapTo(HashSet()) { it.id }
    return justTicked.values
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
