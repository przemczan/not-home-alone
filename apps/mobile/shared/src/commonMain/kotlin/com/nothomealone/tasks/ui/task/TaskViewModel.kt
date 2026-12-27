package com.nothomealone.tasks.ui.task

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.tasks.data.DeleteScope
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.data.TasksRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** The actions the task's panel sends itself, one at a time; marking done goes through the list's TaskActions. */
enum class TaskAction { Delete, Share }

/**
 * One task in its panel: the task, the members it names, the member's [TaskViewer], how many
 * comments it has, and Delete, Share and the checklist's ticks. A step ticks at once and the server is asked
 * after; a failure puts it back and says why. What was sent goes through though the panel, and this with it, closes
 * meanwhile.
 */
class TaskViewModel(
    val taskId: String,
    private val repository: TasksRepository,
    membersRepository: MembersRepository,
    viewer: Flow<TaskViewer>,
) : ViewModel() {
    private val pending = MutableStateFlow<TaskAction?>(null)
    private val failure = MutableStateFlow<Exception?>(null)

    /** Steps ticked or unticked here that the server hasn't answered yet, by id. */
    private val ticking = MutableStateFlow<Map<String, Boolean>>(emptyMap())
    private val deletedChannel = Channel<Unit>(Channel.CONFLATED)

    /** Once the task is deleted here, which closes its panel. */
    val deleted: Flow<Unit> = deletedChannel.receiveAsFlow()

    val uiState: StateFlow<TaskUiState> =
        combine(
            combine(repository.task(taskId), ticking) { loaded, ticks -> loaded.mapContent { it.withTicks(ticks) } },
            membersRepository.members.map { (it as? LoadState.Content)?.data.orEmpty().associateBy(Member::id) },
            repository.comments(taskId).map { (it as? LoadState.Content)?.data?.size },
            viewer,
            combine(pending, failure) { action, error -> action to error },
        ) { loaded, members, comments, current, (action, error) ->
            TaskUiState(task = loaded, members = members, commentCount = comments, viewer = current, pending = action, failure = error)
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), TaskUiState())

    /** "Try again" on the task. */
    suspend fun refresh() = repository.refreshTask(taskId)

    /** Deletes [task]: of a repeating one, [scope]'s copies; [scope] is null for one that doesn't repeat. */
    fun onDelete(
        task: Task,
        scope: DeleteScope?,
    ) = run(TaskAction.Delete) {
        repository.deleteTask(task.id, scope)
        deletedChannel.send(Unit)
    }

    /** Shares the member's own private task with the family. */
    fun onShare(task: Task) = run(TaskAction.Share) { repository.shareTask(task.id) }

    /** Ticks or unticks a step of the checklist, shown at once. */
    fun onTickStep(
        stepId: String,
        ticked: Boolean,
    ) {
        if (stepId in ticking.value) return
        ticking.update { it + (stepId to ticked) }
        failure.value = null
        viewModelScope.launch {
            try {
                withContext(NonCancellable) {
                    if (ticked) repository.tickChecklistStep(taskId, stepId) else repository.untickChecklistStep(taskId, stepId)
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                failure.value = error
            } finally {
                ticking.update { it - stepId }
            }
        }
    }

    private fun run(
        action: TaskAction,
        send: suspend () -> Unit,
    ) {
        if (pending.value != null) return
        pending.value = action
        failure.value = null
        viewModelScope.launch {
            try {
                withContext(NonCancellable) { send() }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                failure.value = error
            } finally {
                // A deleted task stays pending while its panel closes, so it doesn't show as one gone elsewhere.
                if (action != TaskAction.Delete || failure.value != null) pending.value = null
            }
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class TaskUiState(
    val task: LoadState<Task> = LoadState.Loading,
    val members: Map<String, Member> = emptyMap(),
    /** How many comments the task has; null until they load. */
    val commentCount: Int? = null,
    val viewer: TaskViewer = TaskViewer.None,
    val pending: TaskAction? = null,
    /** Why the last action failed, said over the dock; null while none did. */
    val failure: Exception? = null,
)

private fun Task.withTicks(ticks: Map<String, Boolean>): Task =
    if (ticks.isEmpty()) {
        this
    } else {
        copy(
            checklist = checklist.map { step -> ticks[step.id]?.let { step.copy(ticked = it) } ?: step },
            madeThrough = madeThrough.changedDirectly(),
        )
    }
