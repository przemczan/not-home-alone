package com.nothomealone.tasks.ui.form

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskAssignee
import com.nothomealone.tasks.data.TaskFormError
import com.nothomealone.tasks.data.TaskFormException
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.data.TasksRepository
import com.nothomealone.tasks.data.familyTimeZoneOf
import kotlinx.coroutines.CancellationException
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
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import kotlinx.datetime.toLocalDateTime
import kotlin.time.Clock

/** What the form opens for: a new task, or [task] to edit. */
sealed interface TaskFormRequest {
    data object New : TaskFormRequest

    data class Edit(
        val task: Task,
    ) : TaskFormRequest
}

/**
 * What a field of the form shows as its error: a missing title, the server's refusal of the member given it,
 * points that aren't a whole number from 0 to 100, or points the server refused as Rewards is off.
 */
enum class TaskFieldError { NeedsTitle, AssigneeNotAllowed, PointsInvalid, PointsNeedRewards }

/**
 * Why the last save failed, shown above the form: the server refused a private task's member, or points once the
 * points field had gone with Rewards, or anything else.
 */
enum class TaskSaveFailure { AssigneeNotAllowed, PointsNeedRewards, Failed }

/**
 * The task form (design 9.3) for [request], as the web's task-form.tsx: the draft, the checks made before sending
 * and the save. A date or a time picked first starts on today and the next whole hour of [clock] in [familyZone].
 * Saving answers the task the server returns through [saved]; the server's refusal of the member it is given to
 * shows on Given to, of points while Rewards is off on Points, any other failure as "couldn't be saved". A Parent
 * sets the points while Rewards is on ([TaskViewer.maySetPoints]); nobody else sends any.
 */
class TaskFormViewModel(
    val request: TaskFormRequest,
    private val repository: TasksRepository,
    membersRepository: MembersRepository,
    viewer: Flow<TaskViewer>,
    familyZone: String,
    clock: Clock,
) : ViewModel() {
    private val initial: TaskDraft =
        when (request) {
            TaskFormRequest.New -> newTaskDraft()
            is TaskFormRequest.Edit -> taskDraftOf(request.task)
        }
    private val now = clock.now().toLocalDateTime(familyTimeZoneOf(familyZone))
    private val today: LocalDate = now.date
    private val nextHour: LocalTime = LocalTime((now.hour + 1) % HOURS_A_DAY, 0)
    private val form = MutableStateFlow(FormState(draft = initial))
    private val savedChannel = Channel<Task>(Channel.CONFLATED)
    private val viewerState: StateFlow<TaskViewer> = viewer.stateIn(viewModelScope, SharingStarted.Eagerly, TaskViewer.None)

    /** The edited task's state, which locks its points once done; null for a new task. */
    private val editedStatus: TaskStatus? = (request as? TaskFormRequest.Edit)?.task?.status

    /** The task as saved, or as it was when nothing changed: the form closes and the host shows it. */
    val saved: Flow<Task> = savedChannel.receiveAsFlow()

    val uiState: StateFlow<TaskFormUiState> =
        combine(
            form,
            repository.assignees.map { (it as? LoadState.Content)?.data.orEmpty() },
            membersRepository.members.map { (it as? LoadState.Content)?.data.orEmpty() },
            viewerState,
        ) { state, assignees, members, taskViewer ->
            uiStateOf(state, assigneeOptions(assignees, members, state.draft), members, taskViewer)
        }.stateIn(
            viewModelScope,
            SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS),
            uiStateOf(form.value, emptyList(), emptyList(), viewerState.value),
        )

    /** Changes the draft; the server's refusal of the last save no longer stands once the member changes anything. */
    fun onDraftChange(change: TaskDraft.() -> TaskDraft) {
        form.update { state ->
            val next = state.draft.change()
            if (next == state.draft) {
                state
            } else {
                state.copy(
                    draft = next,
                    titleTouched = state.titleTouched || next.title != state.draft.title,
                    serverError = null,
                    saveFailed = false,
                )
            }
        }
    }

    /** Make the task, or Save changes; the button is off while the draft has problems or, editing, no changes. */
    fun onSave() {
        val state = form.value
        val withPoints = withPoints(state.draft, viewerState.value)
        if (state.saving || problemsOf(state.draft, withPoints).isNotEmpty()) return
        val task = (request as? TaskFormRequest.Edit)?.task
        if (task == null) {
            send { repository.createTask(newTaskOf(state.draft, withPoints)) }
            return
        }
        val changes = changesOf(task, state.draft, withPoints)
        if (changes.isEmpty) savedChannel.trySend(task) else send { repository.changeTask(task.id, changes) }
    }

    private fun send(save: suspend () -> Task) {
        form.update { it.copy(saving = true, serverError = null, saveFailed = false) }
        viewModelScope.launch {
            try {
                savedChannel.send(save())
                form.update { it.copy(saving = false) }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (refused: TaskFormException) {
                form.update { it.copy(saving = false, serverError = refused.error) }
            } catch (_: Exception) {
                form.update { it.copy(saving = false, saveFailed = true) }
            }
        }
    }

    /** Whether the points field shows, and its points go: a Parent's, while Rewards is on, never on a private task. */
    private fun withPoints(
        draft: TaskDraft,
        viewer: TaskViewer,
    ): Boolean = viewer.maySetPoints(draft.private, editedStatus)

    /** What keeps [draft] from being sent; points only count where they are sent. */
    private fun problemsOf(
        draft: TaskDraft,
        withPoints: Boolean,
    ): Set<TaskDraftProblem> = if (withPoints) draft.problems() else draft.problems() - TaskDraftProblem.PointsInvalid

    private fun uiStateOf(
        state: FormState,
        assignees: List<TaskAssignee>,
        members: List<Member>,
        viewer: TaskViewer,
    ): TaskFormUiState {
        val draft = state.draft
        val withPoints = withPoints(draft, viewer)
        val problems = problemsOf(draft, withPoints)
        val valid = problems.isEmpty()
        val changed =
            when (request) {
                TaskFormRequest.New -> true
                is TaskFormRequest.Edit -> !changesOf(request.task, draft, withPoints).isEmpty
            }
        // A refused member shows on Given to, while it shows; a private task has none, so the alert says it.
        val assigneeRefused = state.serverError == TaskFormError.AssigneeNotAllowed
        // Refused points show on Points; once the field went with Rewards, the alert says it.
        val pointsRefused = state.serverError == TaskFormError.PointsNeedRewards
        return TaskFormUiState(
            draft = draft,
            isNew = request is TaskFormRequest.New,
            hasChanges = draft != initial,
            canSave = valid && changed && !state.saving,
            errors =
                buildSet {
                    if (state.titleTouched && TaskDraftProblem.NeedsTitle in problems) add(TaskFieldError.NeedsTitle)
                    if (assigneeRefused && !draft.private) add(TaskFieldError.AssigneeNotAllowed)
                    if (withPoints && TaskDraftProblem.PointsInvalid in problems) add(TaskFieldError.PointsInvalid)
                    if (withPoints && pointsRefused) add(TaskFieldError.PointsNeedRewards)
                },
            saveFailure =
                when {
                    state.saveFailed -> TaskSaveFailure.Failed
                    assigneeRefused && draft.private -> TaskSaveFailure.AssigneeNotAllowed
                    pointsRefused && !withPoints -> TaskSaveFailure.PointsNeedRewards
                    else -> null
                },
            showsPoints = withPoints,
            saving = state.saving,
            assignees = assignees,
            members = members,
            memberId = viewer.memberId,
            today = today,
            nextHour = nextHour,
        )
    }

    /**
     * The members a task may be given to, and the one it is given to now if they no longer may, so the chips never
     * show someone else chosen; the server says why when it is saved. A name nobody knows is left empty.
     */
    private fun assigneeOptions(
        assignees: List<TaskAssignee>,
        members: List<Member>,
        draft: TaskDraft,
    ): List<TaskAssignee> {
        val chosen = draft.assigneeId ?: return assignees
        if (assignees.any { it.memberId == chosen }) return assignees
        return assignees + TaskAssignee(chosen, members.firstOrNull { it.id == chosen }?.displayName.orEmpty())
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
        const val HOURS_A_DAY = 24
    }
}

/** The form's own state: the draft and how its last save went. */
private data class FormState(
    val draft: TaskDraft,
    /** Whether the member typed in the title, after which an empty one says so. */
    val titleTouched: Boolean = false,
    val serverError: TaskFormError? = null,
    val saveFailed: Boolean = false,
    val saving: Boolean = false,
)

data class TaskFormUiState(
    val draft: TaskDraft,
    val isNew: Boolean,
    /** Whether the member changed anything since the form opened, so closing asks first. */
    val hasChanges: Boolean = false,
    /** Whether Save is on: the draft may be sent and, editing, something changed. */
    val canSave: Boolean = false,
    val errors: Set<TaskFieldError> = emptySet(),
    val saveFailure: TaskSaveFailure? = null,
    val saving: Boolean = false,
    /** Whether the points field shows: a Parent's, while Rewards is on, on a task that isn't private or done. */
    val showsPoints: Boolean = false,
    /** Whom the task may be given to, as the chips offer them after Anyone. */
    val assignees: List<TaskAssignee> = emptyList(),
    val members: List<Member> = emptyList(),
    /** The member filling the form, whose own a private task is. */
    val memberId: String? = null,
    /** Where the date picker starts while the task has no date. */
    val today: LocalDate,
    /** Where the time picker starts while the task has no time. */
    val nextHour: LocalTime,
)
