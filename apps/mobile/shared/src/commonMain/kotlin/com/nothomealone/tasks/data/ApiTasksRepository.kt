package com.nothomealone.tasks.data

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.api.models.AddCalendarEventCommentRequest
import com.nothomealone.api.models.SendBackTaskRequest
import com.nothomealone.comments.Comment
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

class ApiTasksRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
) : TasksRepository {
    /**
     * Completed's pages loaded so far, with where the next one starts: the cache keeps only the [TaskList], and
     * loading Completed again, as a refresh or an invalidation does, starts again at the first page.
     */
    private var completed: CompletedPages? = null
    private val completedMutex = Mutex()

    // Made once, so screens collecting them again share one load.
    override val assignees: Flow<LoadState<List<TaskAssignee>>> =
        queryCache.observe(TasksQueries.ASSIGNEES) {
            api()
                .listTaskAssignees()
                .body()
                .assignees
                .mapNotNull { it.toTaskAssignee() }
        }

    override val reminderSetting: Flow<LoadState<TaskReminderSetting>> =
        queryCache.observe(TasksQueries.REMINDER_SETTING) { api().getTaskReminderSetting().body().toReminderSetting() }

    override fun tasks(view: TaskView): Flow<LoadState<TaskList>> =
        queryCache.observe(TasksQueries.tasks(view)) {
            val page = api().listTasks(view.toApi()).body()
            val tasks = page.tasks.map { it.toTask() }
            if (view == TaskView.Completed) {
                val pages = CompletedPages(tasks, page.nextCursor)
                completed = pages
                pages.toTaskList()
            } else {
                // The open views are never paged: the server answers every open task at once.
                TaskList(tasks, hasMore = false)
            }
        }

    override suspend fun loadMoreCompleted() =
        completedMutex.withLock {
            val current = completed ?: return@withLock
            val cursor = current.nextCursor ?: return@withLock
            val page = api().listTasks(DefaultApi.ViewListTasks.completed, cursor).body()
            // Completed loaded again meanwhile, from its first page: this page belongs to the list it replaced.
            if (completed !== current) return@withLock
            val pages = CompletedPages(current.tasks + page.tasks.map { it.toTask() }, page.nextCursor)
            completed = pages
            queryCache.put(TasksQueries.tasks(TaskView.Completed), pages.toTaskList())
        }

    override suspend fun refreshTasks(view: TaskView) = queryCache.refresh(TasksQueries.tasks(view))

    override fun task(taskId: String): Flow<LoadState<Task>> =
        queryCache.observe(TasksQueries.task(taskId)) { api().getTask(taskId).body().toTask() }

    override suspend fun refreshTask(taskId: String) = queryCache.refresh(TasksQueries.task(taskId))

    override suspend fun createTask(task: NewTask): Task = changed(refusedForm { api().createTask(task.toCreateRequest()).body().toTask() })

    override suspend fun changeTask(
        taskId: String,
        changes: TaskChanges,
    ): Task {
        val body = changeTaskBody(changes)
        val task =
            refusedForm {
                signedInApi
                    .api(::TasksApi)
                    .changeTask(taskId, body)
                    .body()
                    .toTask()
            }
        return changed(task)
    }

    override suspend fun deleteTask(
        taskId: String,
        scope: DeleteScope?,
    ) {
        api().deleteTask(taskId, scope?.let { deleted -> DefaultApi.ScopeDeleteTask.entries.first { it.value == deleted.apiValue } })
        // Every task's own key too: deleting a series takes its other open copies with it.
        queryCache.invalidate(TasksQueries.TASKS)
        queryCache.invalidate(TasksQueries.TASK)
    }

    override suspend fun shareTask(taskId: String): Task = changed(api().shareTask(taskId).body().toTask())

    override suspend fun markTaskDone(taskId: String): MarkedDone {
        val marked = api().markTaskDone(taskId).body().toMarkedDone()
        changed(marked.task)
        return marked
    }

    override suspend fun undoTaskDone(taskId: String): UndoneDone {
        val undone = api().undoTaskDone(taskId).body().toUndoneDone()
        // The next copy marking it done made may be gone, so every task's own key loads again.
        queryCache.invalidate(TasksQueries.TASK)
        changed(undone.task)
        return undone
    }

    override suspend fun approveTask(taskId: String): Task = changed(api().approveTask(taskId).body().toTask())

    override suspend fun sendBackTask(
        taskId: String,
        reason: String,
    ): Task {
        val task = api().sendBackTask(taskId, SendBackTaskRequest(reason)).body().toTask()
        // A repeating task's next copy goes with it, unless someone changed it, so every task's own key loads again.
        queryCache.invalidate(TasksQueries.TASK)
        return changed(task)
    }

    override suspend fun tickChecklistStep(
        taskId: String,
        stepId: String,
    ): Task = changed(api().tickChecklistStep(taskId, stepId).body().toTask())

    override suspend fun untickChecklistStep(
        taskId: String,
        stepId: String,
    ): Task = changed(api().untickChecklistStep(taskId, stepId).body().toTask())

    override fun comments(taskId: String): Flow<LoadState<List<Comment>>> =
        queryCache.observe(TasksQueries.comments(taskId)) {
            api()
                .listTaskComments(taskId)
                .body()
                .comments
                .map { it.toComment() }
        }

    override suspend fun refreshComments(taskId: String) = queryCache.refresh(TasksQueries.comments(taskId))

    override suspend fun addComment(
        taskId: String,
        body: String,
    ) {
        api().addTaskComment(taskId, AddCalendarEventCommentRequest(body))
        queryCache.invalidate(TasksQueries.comments(taskId))
    }

    override suspend fun deleteComment(
        taskId: String,
        commentId: String,
    ) {
        api().deleteTaskComment(taskId, commentId)
        queryCache.invalidate(TasksQueries.comments(taskId))
    }

    override suspend fun setReminderSetting(setting: TaskReminderSetting): TaskReminderSetting {
        val saved = api().setTaskReminderSetting(setting.toApi()).body().toReminderSetting()
        queryCache.put(TasksQueries.REMINDER_SETTING, saved)
        return saved
    }

    /**
     * Loads every view again, which a change can move a task in or out of, then keeps the server's answer as its
     * task's own, which would otherwise load again.
     */
    private suspend fun changed(task: Task): Task {
        queryCache.invalidate(TasksQueries.TASKS)
        queryCache.put(TasksQueries.task(task.id), task)
        return task
    }

    private fun api(): DefaultApi = signedInApi.api()
}

private data class CompletedPages(
    val tasks: List<Task>,
    val nextCursor: String?,
) {
    fun toTaskList(): TaskList = TaskList(tasks, hasMore = nextCursor != null)
}

private fun TaskView.toApi(): DefaultApi.ViewListTasks = DefaultApi.ViewListTasks.entries.first { it.value == apiValue }

/** Runs [send], turning a refused form, a 4xx problem of one of [TaskFormError]'s types, into [TaskFormException]. */
private inline fun <T> refusedForm(send: () -> T): T =
    try {
        send()
    } catch (problem: ApiProblemException) {
        throw problem.taskFormError()?.let { TaskFormException(it, problem) } ?: problem
    }

private fun ApiProblemException.taskFormError(): TaskFormError? =
    problem
        .takeIf { it.status in CLIENT_ERRORS && it.type.startsWith(PROBLEM_TYPE_PREFIX) }
        ?.let { TaskFormError.of(it.type.removePrefix(PROBLEM_TYPE_PREFIX)) }

/** A problem's type is its code under this path (packages/contracts/src/problem.ts). */
private const val PROBLEM_TYPE_PREFIX = "/problems/"
private val CLIENT_ERRORS = 400..499
