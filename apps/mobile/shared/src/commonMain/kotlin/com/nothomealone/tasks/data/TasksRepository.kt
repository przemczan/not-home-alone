package com.nothomealone.tasks.data

import com.nothomealone.comments.Comment
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.ModuleKeys
import kotlinx.coroutines.flow.Flow

/**
 * Tasks (docs/tasks/spec.md) through the QueryCache, in memory only (docs/mobile-app/decisions/0006). A live event
 * invalidates what it makes out of date ([com.nothomealone.tasks.TasksModuleEntry]); a change made here invalidates
 * the views and keeps the server's answer as the task's own.
 */
interface TasksRepository {
    /** A view's tasks: every open one for My tasks and All, Completed's pages loaded so far. */
    fun tasks(view: TaskView): Flow<LoadState<TaskList>>

    /** Loads Completed's next page, [COMPLETED_PAGE_SIZE] tasks, onto the ones loaded. */
    suspend fun loadMoreCompleted()

    suspend fun refreshTasks(view: TaskView)

    fun task(taskId: String): Flow<LoadState<Task>>

    suspend fun refreshTask(taskId: String)

    /** The members a task may be given to, by display name. */
    val assignees: Flow<LoadState<List<TaskAssignee>>>

    /** Makes a task; a refused form throws [TaskFormException]. */
    suspend fun createTask(task: NewTask): Task

    /** Sends only [changes]' set fields; a refused form throws [TaskFormException]. */
    suspend fun changeTask(
        taskId: String,
        changes: TaskChanges,
    ): Task

    /** Deletes the task; [scope] only for a repeating one. */
    suspend fun deleteTask(
        taskId: String,
        scope: DeleteScope?,
    )

    /** Shares the owner's private task with the family. */
    suspend fun shareTask(taskId: String): Task

    suspend fun markTaskDone(taskId: String): MarkedDone

    suspend fun undoTaskDone(taskId: String): UndoneDone

    /**
     * A Parent approves a waiting task: it is done and its points are added. A task no longer waiting throws a
     * `task-state-changed` problem.
     */
    suspend fun approveTask(taskId: String): Task

    /**
     * A Parent sends a waiting task back, open again with [reason]. A task no longer waiting throws a
     * `task-state-changed` problem.
     */
    suspend fun sendBackTask(
        taskId: String,
        reason: String,
    ): Task

    suspend fun tickChecklistStep(
        taskId: String,
        stepId: String,
    ): Task

    suspend fun untickChecklistStep(
        taskId: String,
        stepId: String,
    ): Task

    /** The task's comments, oldest first. */
    fun comments(taskId: String): Flow<LoadState<List<Comment>>>

    suspend fun refreshComments(taskId: String)

    suspend fun addComment(
        taskId: String,
        body: String,
    )

    suspend fun deleteComment(
        taskId: String,
        commentId: String,
    )

    val reminderSetting: Flow<LoadState<TaskReminderSetting>>

    suspend fun setReminderSetting(setting: TaskReminderSetting): TaskReminderSetting
}

/** The server refused the form with [error], which the form shows on its field. */
class TaskFormException(
    val error: TaskFormError,
    cause: Throwable? = null,
) : Exception(error.code, cause)

/** The tasks' QueryCache keys; every one is under the module's key, so switching it off loads them all again. */
object TasksQueries {
    const val ROOT = ModuleKeys.TASKS

    /** Every view's list; [tasks] names one. */
    const val TASKS = "$ROOT/tasks"

    /** Every task's own key; [task] names one. */
    const val TASK = "$ROOT/task"

    /** Every task's comments; [comments] names one. */
    const val COMMENTS = "$ROOT/comments"
    const val ASSIGNEES = "$ROOT/assignees"
    const val REMINDER_SETTING = "$ROOT/reminder-setting"

    fun tasks(view: TaskView): String = "$TASKS/${view.apiValue}"

    fun task(taskId: String): String = "$TASK/$taskId"

    fun comments(taskId: String): String = "$COMMENTS/$taskId"
}
