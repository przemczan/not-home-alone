package com.nothomealone.tasks

import com.nothomealone.comments.Comment
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.FieldChange
import com.nothomealone.data.cache.LoadState
import com.nothomealone.tasks.data.ChecklistStep
import com.nothomealone.tasks.data.DEFAULT_TASK_REMINDER_SETTING
import com.nothomealone.tasks.data.DeleteScope
import com.nothomealone.tasks.data.MarkedDone
import com.nothomealone.tasks.data.NewTask
import com.nothomealone.tasks.data.NextTaskOutcome
import com.nothomealone.tasks.data.SentBack
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskAssignee
import com.nothomealone.tasks.data.TaskChanges
import com.nothomealone.tasks.data.TaskFormError
import com.nothomealone.tasks.data.TaskFormException
import com.nothomealone.tasks.data.TaskList
import com.nothomealone.tasks.data.TaskReminderSetting
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.data.TasksRepository
import com.nothomealone.tasks.data.UndoneDone
import io.ktor.http.Headers
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.datetime.DatePeriod
import kotlinx.datetime.plus
import kotlin.time.Instant

/**
 * A [TasksRepository] in memory the tasks' tests drive. Every task lives in [tasks]; the views are worked out of
 * it as the server's are: My tasks the open and waiting ones given to [memberId], All every open and waiting one,
 * Completed the done ones, each in [tasks]' order. Completed's next page is [moreCompleted], which
 * [loadMoreCompleted] moves in. Each write changes [tasks] as the server would, and every call is recorded in
 * [calls].
 *
 * [viewStates] and [taskStates] show a view or a task as Loading or an error instead of its content. [failNext]
 * makes the next write throw, [failNextSave] refuses the next create or change with a form error, and [failure]
 * makes every write throw. [waitsForApproval] has a task with points marked done wait for a Parent, as a Child's
 * does while Rewards is on; approving or sending back a task no longer waiting throws `task-state-changed`.
 */
class FakeTasksRepository(
    tasks: List<Task> = emptyList(),
    moreCompleted: List<Task> = emptyList(),
    val memberId: String = ME,
    assignees: List<TaskAssignee> = FakeTasksRepository.assignees,
    comments: Map<String, List<Comment>> = emptyMap(),
    reminderSetting: TaskReminderSetting = DEFAULT_TASK_REMINDER_SETTING,
) : TasksRepository {
    val tasks = MutableStateFlow(tasks)
    val moreCompleted = MutableStateFlow(moreCompleted)

    /** A view's state shown instead of its content, such as [LoadState.Loading] or an [LoadState.Error]. */
    val viewStates = MutableStateFlow<Map<TaskView, LoadState<TaskList>>>(emptyMap())

    /** A task's state shown instead of its content, by its id. */
    val taskStates = MutableStateFlow<Map<String, LoadState<Task>>>(emptyMap())
    val assigneesState = MutableStateFlow<LoadState<List<TaskAssignee>>>(LoadState.Content(assignees, LOADED_AT))
    val comments = MutableStateFlow(comments)
    val reminderSettingState = MutableStateFlow<LoadState<TaskReminderSetting>>(LoadState.Content(reminderSetting, LOADED_AT))

    /** Every call, in order. */
    val calls = mutableListOf<Call>()

    /** Makes every write throw, until set back to null. */
    var failure: Exception? = null

    /** What [undoTaskDone] says became of the next copy marking a repeating task done made. */
    var nextCopyOnUndo: NextTaskOutcome = NextTaskOutcome.Removed

    /** Whether a task with points marked done waits for a Parent's approval, as a Child's does while Rewards is on. */
    var waitsForApproval: Boolean = false

    /** Holds [markTaskDone]'s answer until completed, as a slow server does; null answers at once. */
    var markDoneAnswer: CompletableDeferred<Unit>? = null

    /** The same for [refreshTasks], which returns once the view loaded again. */
    var refreshAnswer: CompletableDeferred<Unit>? = null

    /** The same for [tickChecklistStep]. */
    var tickAnswer: CompletableDeferred<Unit>? = null
    private var nextFailure: Exception? = null
    private var made = 0

    sealed interface Call {
        data class Refresh(
            val what: String,
        ) : Call

        data object LoadMoreCompleted : Call

        data class Create(
            val task: NewTask,
        ) : Call

        data class Change(
            val taskId: String,
            val changes: TaskChanges,
        ) : Call

        data class Delete(
            val taskId: String,
            val scope: DeleteScope?,
        ) : Call

        data class Share(
            val taskId: String,
        ) : Call

        data class MarkDone(
            val taskId: String,
        ) : Call

        data class UndoDone(
            val taskId: String,
        ) : Call

        data class Approve(
            val taskId: String,
        ) : Call

        data class SendBack(
            val taskId: String,
            val reason: String,
        ) : Call

        data class Tick(
            val taskId: String,
            val stepId: String,
        ) : Call

        data class Untick(
            val taskId: String,
            val stepId: String,
        ) : Call

        data class AddComment(
            val taskId: String,
            val body: String,
        ) : Call

        data class DeleteComment(
            val taskId: String,
            val commentId: String,
        ) : Call

        data class SetReminderSetting(
            val setting: TaskReminderSetting,
        ) : Call
    }

    /** Makes the next write throw [failure]; the one after goes through. */
    fun failNext(failure: Exception) {
        nextFailure = failure
    }

    /** Refuses the next create or change with [error], as the server refuses a form; the one after saves. */
    fun failNextSave(error: TaskFormError) {
        nextFailure = TaskFormException(error)
    }

    /** The view's tasks as they stand now. */
    fun tasksOf(view: TaskView): List<Task> =
        tasks.value.filter { task ->
            when (view) {
                TaskView.Mine -> task.status != TaskStatus.Done && task.assigneeId == memberId
                TaskView.All -> task.status != TaskStatus.Done
                TaskView.Completed -> task.status == TaskStatus.Done
            }
        }

    override fun tasks(view: TaskView): Flow<LoadState<TaskList>> =
        combine(tasks, moreCompleted, viewStates) { _, more, states ->
            states[view] ?: LoadState.Content(
                TaskList(tasksOf(view), hasMore = view == TaskView.Completed && more.isNotEmpty()),
                LOADED_AT,
            )
        }

    override suspend fun loadMoreCompleted() {
        calls += Call.LoadMoreCompleted
        write()
        val page = moreCompleted.value
        moreCompleted.value = emptyList()
        tasks.update { it + page }
    }

    override suspend fun refreshTasks(view: TaskView) {
        calls += Call.Refresh("tasks ${view.apiValue}")
        refreshAnswer?.await()
    }

    override fun task(taskId: String): Flow<LoadState<Task>> =
        combine(tasks, taskStates) { all, states ->
            states[taskId] ?: all.firstOrNull { it.id == taskId }?.let { LoadState.Content(it, LOADED_AT) }
                ?: LoadState.Error(NoSuchElementException("No task $taskId"))
        }

    override suspend fun refreshTask(taskId: String) {
        calls += Call.Refresh("task $taskId")
    }

    override val assignees: Flow<LoadState<List<TaskAssignee>>> = assigneesState

    override suspend fun createTask(task: NewTask): Task {
        calls += Call.Create(task)
        write()
        made += 1
        val created =
            com.nothomealone.tasks.task(
                id = "new-task-$made",
                title = task.title,
                description = task.description,
                category = task.category,
                priority = task.priority,
                assigneeId = if (task.private) memberId else task.assigneeId,
                private = task.private,
                ownerId = memberId,
                dueDate = task.dueDate,
                dueTime = task.dueTime,
                points = task.points ?: 0,
                checklist = task.checklist.mapIndexed { index, text -> ChecklistStep("new-task-$made-step-$index", text, ticked = false) },
                repeat = task.repeat,
            )
        tasks.update { it + created }
        return created
    }

    override suspend fun changeTask(
        taskId: String,
        changes: TaskChanges,
    ): Task {
        calls += Call.Change(taskId, changes)
        write()
        return replace(taskId) { task ->
            val dueDate = changes.dueDate.applyTo(task.dueDate)
            task.copy(
                title = changes.title ?: task.title,
                description = changes.description ?: task.description,
                category = changes.category ?: task.category,
                priority = changes.priority ?: task.priority,
                assigneeId = changes.assigneeId.applyTo(task.assigneeId),
                dueDate = dueDate,
                // Clearing the due date clears the time too, as the server does.
                dueTime = changes.dueTime.applyTo(task.dueTime).takeIf { dueDate != null },
                checklist =
                    changes.checklist?.mapIndexed { index, step ->
                        val kept = task.checklist.firstOrNull { it.id == step.id }
                        ChecklistStep(step.id ?: "$taskId-step-new-$index", step.text, kept?.ticked ?: false)
                    } ?: task.checklist,
                repeat = changes.repeat.applyTo(task.repeat),
                points = changes.points ?: task.points,
            )
        }
    }

    /** The field as it is after this change: as it was when left out, else the change's value, null for cleared. */
    private fun <T : Any> FieldChange<T>?.applyTo(current: T?): T? = if (this == null) current else value

    override suspend fun deleteTask(
        taskId: String,
        scope: DeleteScope?,
    ) {
        calls += Call.Delete(taskId, scope)
        write()
        // A series takes its other open copies with it; the done ones stay.
        val deleted = tasks.value.firstOrNull { it.id == taskId }
        val seriesId = if (scope == DeleteScope.Series) deleted?.seriesId else null
        tasks.update { all ->
            all.filterNot { task ->
                task.id == taskId || (seriesId != null && task.seriesId == seriesId && task.status != TaskStatus.Done)
            }
        }
    }

    override suspend fun shareTask(taskId: String): Task {
        calls += Call.Share(taskId)
        write()
        return replace(taskId) { it.copy(private = false) }
    }

    /** Marks the task done; a repeating one makes its next copy, `<id>-next`, due a week later, as the server would. */
    override suspend fun markTaskDone(taskId: String): MarkedDone {
        calls += Call.MarkDone(taskId)
        markDoneAnswer?.await()
        write()
        val done =
            replace(taskId) {
                val waits = waitsForApproval && it.points > 0
                it.copy(status = if (waits) TaskStatus.WaitingForApproval else TaskStatus.Done, doneBy = memberId, doneAt = LOADED_AT)
            }
        if (done.repeat == null) return MarkedDone(done, nextTaskId = null)
        val nextDue = done.dueDate?.plus(DatePeriod(days = 7))
        val next = done.copy(id = "$taskId-next", status = TaskStatus.Open, doneBy = null, doneAt = null, dueDate = nextDue)
        tasks.update { it + next }
        return MarkedDone(done, nextTaskId = next.id)
    }

    /** Opens the task again; of a repeating one, the next copy goes or stays as [nextCopyOnUndo] says. */
    override suspend fun undoTaskDone(taskId: String): UndoneDone {
        calls += Call.UndoDone(taskId)
        write()
        val open = replace(taskId) { it.copy(status = TaskStatus.Open, doneBy = null, doneAt = null) }
        if (tasks.value.none { it.id == "$taskId-next" }) return UndoneDone(open, NextTaskOutcome.None)
        if (nextCopyOnUndo == NextTaskOutcome.Removed) tasks.update { all -> all.filterNot { it.id == "$taskId-next" } }
        return UndoneDone(open, nextCopyOnUndo)
    }

    /** Approves a waiting task: done, its points added to whoever marked it done. */
    override suspend fun approveTask(taskId: String): Task {
        calls += Call.Approve(taskId)
        write()
        return replace(taskId) { task ->
            if (task.status != TaskStatus.WaitingForApproval) throw stateChanged()
            task.copy(
                status = TaskStatus.Done,
                pointsAdded = task.points,
                pointsMemberId = task.doneBy,
                approvedBy = memberId,
                approvedAt = LOADED_AT,
            )
        }
    }

    /** Sends a waiting task back, open again with [reason]. */
    override suspend fun sendBackTask(
        taskId: String,
        reason: String,
    ): Task {
        calls += Call.SendBack(taskId, reason)
        write()
        return replace(taskId) { task ->
            if (task.status != TaskStatus.WaitingForApproval) throw stateChanged()
            task.copy(status = TaskStatus.Open, doneBy = null, doneAt = null, sentBack = SentBack(LOADED_AT, reason))
        }
    }

    override suspend fun tickChecklistStep(
        taskId: String,
        stepId: String,
    ): Task {
        calls += Call.Tick(taskId, stepId)
        tickAnswer?.await()
        write()
        return tick(taskId, stepId, ticked = true)
    }

    override suspend fun untickChecklistStep(
        taskId: String,
        stepId: String,
    ): Task {
        calls += Call.Untick(taskId, stepId)
        write()
        return tick(taskId, stepId, ticked = false)
    }

    private fun tick(
        taskId: String,
        stepId: String,
        ticked: Boolean,
    ): Task =
        replace(taskId) { task ->
            task.copy(checklist = task.checklist.map { if (it.id == stepId) it.copy(ticked = ticked) else it })
        }

    override fun comments(taskId: String): Flow<LoadState<List<Comment>>> =
        comments.map { LoadState.Content(it[taskId].orEmpty(), LOADED_AT) }

    override suspend fun refreshComments(taskId: String) {
        calls += Call.Refresh("comments $taskId")
    }

    override suspend fun addComment(
        taskId: String,
        body: String,
    ) {
        calls += Call.AddComment(taskId, body)
        write()
        made += 1
        val comment = Comment("comment-$made", memberId, body, LOADED_AT)
        comments.update { it + (taskId to it[taskId].orEmpty() + comment) }
    }

    override suspend fun deleteComment(
        taskId: String,
        commentId: String,
    ) {
        calls += Call.DeleteComment(taskId, commentId)
        write()
        comments.update { all -> all + (taskId to all[taskId].orEmpty().filterNot { it.id == commentId }) }
    }

    override val reminderSetting: Flow<LoadState<TaskReminderSetting>> = reminderSettingState

    override suspend fun setReminderSetting(setting: TaskReminderSetting): TaskReminderSetting {
        calls += Call.SetReminderSetting(setting)
        write()
        reminderSettingState.value = LoadState.Content(setting, LOADED_AT)
        return setting
    }

    private fun write() {
        failure?.let { throw it }
        nextFailure?.let { failure ->
            nextFailure = null
            throw failure
        }
    }

    /** Changes the task [taskId] with [change] in [tasks] and returns it; one that isn't there throws. */
    private fun replace(
        taskId: String,
        change: (Task) -> Task,
    ): Task {
        val changed = change(tasks.value.firstOrNull { it.id == taskId } ?: throw NoSuchElementException("No task $taskId"))
        tasks.update { all -> all.map { if (it.id == taskId) changed else it } }
        return changed
    }

    companion object {
        /** The server's answer when another Parent decided on the task first. */
        fun stateChanged(): ApiProblemException =
            ApiProblemException(
                ApiProblem(type = "/problems/task-state-changed", title = "Task state changed", status = 409),
                Headers.Empty,
            )

        val LOADED_AT: Instant = Instant.parse("2026-12-21T11:59:00Z")

        val assignees: List<TaskAssignee> = listOf(TaskAssignee(ME, "Anna Nowak"), TaskAssignee(OTHER, "Ola Nowak"))
    }
}
