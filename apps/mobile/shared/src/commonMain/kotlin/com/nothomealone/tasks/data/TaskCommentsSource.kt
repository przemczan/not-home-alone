package com.nothomealone.tasks.data

import com.nothomealone.comments.Comment
import com.nothomealone.comments.CommentsSource
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged

/**
 * A task's comments for the shared comments thread. A comment may mention whoever the task may be given to,
 * the viewer left out; a private task's comments mention nobody, as only its owner sees it. Until the task, the
 * assignees and the members are loaded, nobody is offered.
 *
 * [viewer] is a StateFlow as [mayDelete] answers at once, from the viewer as they are now; [task] is the task's
 * own state, which the task's screen already observes.
 */
class TaskCommentsSource(
    private val taskId: String,
    private val repository: TasksRepository,
    members: MembersRepository,
    private val viewer: StateFlow<TaskViewer>,
    task: Flow<LoadState<Task>> = repository.task(taskId),
) : CommentsSource {
    override val comments: Flow<LoadState<List<Comment>>> = repository.comments(taskId)

    override val mentionCandidates: Flow<List<Member>> =
        combine(task, repository.assignees, members.members, viewer) { taskState, assignees, family, current ->
            val shownTask = (taskState as? LoadState.Content)?.data
            val assigneeIds = (assignees as? LoadState.Content)?.data?.map { it.memberId }
            val byId = (family as? LoadState.Content)?.data?.associateBy { it.id }
            if (shownTask == null || shownTask.private || assigneeIds == null || byId == null) {
                emptyList()
            } else {
                assigneeIds.filter { it != current.memberId }.mapNotNull { byId[it] }
            }
        }.distinctUntilChanged()

    override fun mayDelete(comment: Comment): Boolean = viewer.value.mayDeleteComment(comment.authorId)

    override suspend fun refresh() = repository.refreshComments(taskId)

    override suspend fun add(body: String) = repository.addComment(taskId, body)

    override suspend fun delete(commentId: String) = repository.deleteComment(taskId, commentId)
}
