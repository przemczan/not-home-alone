package com.nothomealone.tasks.data

import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.modules.ModulePermission
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged

/**
 * Who looks at a task, as the server's rules read them (docs/tasks/spec.md), as the web's task-rules.ts works them
 * out. Private tasks need no rule here: the server shows one to its owner alone, and refuses anything else either
 * way.
 */
data class TaskViewer(
    /** The signed-in member; null while signed out. */
    val memberId: String?,
    val role: MemberRole?,
    val isAdmin: Boolean,
    /** The member's permission on tasks; null until loaded or while tasks are off. */
    val permission: ModulePermission?,
    /** Whether the family's Rewards module is on for the member; nothing about points shows while it is off. */
    val rewardsOn: Boolean = false,
) {
    private val isParent: Boolean get() = role == MemberRole.Parent

    /** Points show on tasks, their rows, sheet, form and notices, only while Rewards is on. */
    val showsPoints: Boolean get() = rewardsOn

    /** Changing a task, giving it included, and making one need edit. */
    val mayEdit: Boolean get() = permission == ModulePermission.Edit

    /** Whether the task is the viewer's own to do: given to them, or to Anyone. */
    private fun isForViewer(task: Task): Boolean = task.assigneeId == null || task.assigneeId == memberId

    /** An open task given to the viewer or to Anyone needs view; one given to another needs edit. */
    fun mayMarkDone(task: Task): Boolean = memberId != null && task.status == TaskStatus.Open && (isForViewer(task) || mayEdit)

    /**
     * A task that added no points, waiting or done, is opened again by whoever marked it done or by a Parent; a done
     * task whose points were added, by a Parent alone, as the undo takes them back (tasks 0003).
     */
    fun mayUndoDone(task: Task): Boolean =
        when {
            task.status == TaskStatus.Open || memberId == null -> false
            isParent -> true
            else -> task.pointsAdded == 0 && task.doneBy == memberId
        }

    /** A Parent approves, or sends back, a task waiting for approval; Rewards being off doesn't stop it. */
    fun mayApprove(task: Task): Boolean = isParent && task.status == TaskStatus.WaitingForApproval

    /**
     * A Parent sets a task's points while Rewards is on, never on a private task, and only while it is open or
     * waiting: a done task's points are locked. A new task passes a null [status].
     */
    fun maySetPoints(
        private: Boolean,
        status: TaskStatus?,
    ): Boolean = rewardsOn && isParent && !private && status != TaskStatus.Done

    /** A Parent filters the All view to the tasks waiting for their approval. */
    val mayFilterWaiting: Boolean get() = isParent

    /** A step of a task given to the viewer needs view; of any other task, Anyone's included, edit. */
    fun mayTickSteps(task: Task): Boolean = memberId != null && (task.assigneeId == memberId || mayEdit)

    /** Only the owner of a private task shares it, and that needs edit. */
    fun mayShare(task: Task): Boolean = task.private && mayEdit && memberId != null && task.ownerId == memberId

    /** Deleting needs edit, and to be the task's owner, a Parent or an admin. */
    fun mayDelete(task: Task): Boolean = mayEdit && memberId != null && (task.ownerId == memberId || isParent || isAdmin)

    /** Deleting a comment is for its author, a Parent or an admin; anyone who sees the task comments. */
    fun mayDeleteComment(authorId: String): Boolean = memberId != null && (authorId == memberId || isParent || isAdmin)

    companion object {
        /** Nothing allowed, until the session and the modules load. */
        val None: TaskViewer = TaskViewer(memberId = null, role = null, isAdmin = false, permission = null)
    }
}

/** The member's [TaskViewer] from their session, their permission on tasks and whether Rewards is on. */
fun taskViewerOf(
    session: Flow<SessionState>,
    permission: Flow<ModulePermission?>,
    rewardsOn: Flow<Boolean>,
): Flow<TaskViewer> =
    combine(session, permission, rewardsOn) { state, modulePermission, rewards ->
        val member = (state as? SessionState.SignedIn)?.member
        TaskViewer(
            memberId = member?.id,
            role = member?.role,
            isAdmin = member?.isAdmin ?: false,
            permission = modulePermission,
            rewardsOn = rewards,
        )
    }.distinctUntilChanged()
