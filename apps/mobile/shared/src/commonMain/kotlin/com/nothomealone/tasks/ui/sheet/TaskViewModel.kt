package com.nothomealone.tasks.ui.sheet

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.tasks.data.DeleteScope
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.data.TasksRepository
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.take
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Why the task's sheet closes on its own. */
enum class TaskClosed {
    /** The member deleted it here. */
    Deleted,

    /** It was deleted elsewhere, or is no longer the member's to see. */
    Gone,
}

/** The actions the task's sheet sends itself, one at a time; marking done goes through the list's TaskActions. */
enum class TaskAction { Delete, Share }

/**
 * One task in its sheet (design 9.2): the task, the members it names, the member's [TaskViewer], how many
 * comments it has, and Delete, Share and the checklist's ticks. A step ticks at once and the server is asked
 * after; a failure puts it back and says why. The sheet closes through [closed] once the task is deleted here,
 * or is gone: deleted elsewhere, or no longer the member's to see (not found).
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
    private val task: Flow<LoadState<Task>> = repository.task(taskId)

    /** The sheet closes: the task was deleted here, or it is gone. */
    val closed: Flow<TaskClosed> =
        merge(
            deletedChannel.receiveAsFlow().map { TaskClosed.Deleted },
            task.filter { (it as? LoadState.Error)?.cause.isNotFound() }.take(1).map { TaskClosed.Gone },
        )

    val uiState: StateFlow<TaskUiState> =
        combine(
            combine(task, ticking) { loaded, ticks -> loaded.mapContent { it.withTicks(ticks) } },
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
                if (ticked) repository.tickChecklistStep(taskId, stepId) else repository.untickChecklistStep(taskId, stepId)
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
                send()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                failure.value = error
            } finally {
                pending.value = null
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
    /** Why the last action failed, said on the sheet; null while none did. */
    val failure: Exception? = null,
)

private fun Task.withTicks(ticks: Map<String, Boolean>): Task =
    if (ticks.isEmpty()) this else copy(checklist = checklist.map { step -> ticks[step.id]?.let { step.copy(ticked = it) } ?: step })

/** Whether the server said the task isn't there, or isn't the member's to see. */
internal fun Exception?.isNotFound(): Boolean = (this as? ApiProblemException)?.problem?.status == HttpStatusCode.NotFound.value
