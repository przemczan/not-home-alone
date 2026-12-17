package com.nothomealone.calendar.data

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
 * One occurrence's comments for the shared comments thread, as the web's event-comments.tsx gives them: a changed
 * occurrence's own, otherwise the event's or series'. A comment may mention the members who may take part, the
 * viewer left out; a private event's comments mention nobody, as only its owner sees it. Until the event, the
 * participants and the members are loaded, nobody is offered. Profile birthdays have no event, so no comments.
 *
 * [permissions] is a StateFlow as [mayDelete] answers at once, from the viewer as they are now; [event] is the
 * occurrence's own state, which the event's screen already observes.
 */
class CalendarCommentsSource(
    private val eventId: String,
    private val occurrence: String?,
    private val repository: CalendarRepository,
    members: MembersRepository,
    private val permissions: StateFlow<CalendarPermissions>,
    event: Flow<LoadState<CalendarEvent>> = repository.event(eventId, occurrence),
) : CommentsSource {
    override val comments: Flow<LoadState<List<Comment>>> = repository.comments(eventId, occurrence)

    override val mentionCandidates: Flow<List<Member>> =
        combine(event, repository.participants, members.members, permissions) { eventState, participants, family, current ->
            val shownEvent = (eventState as? LoadState.Content)?.data
            val participantIds = (participants as? LoadState.Content)?.data?.map { it.memberId }
            val byId = (family as? LoadState.Content)?.data?.associateBy { it.id }
            if (shownEvent == null || shownEvent.private || participantIds == null || byId == null) {
                emptyList()
            } else {
                participantIds.filter { it != current.memberId }.mapNotNull { byId[it] }
            }
        }.distinctUntilChanged()

    override fun mayDelete(comment: Comment): Boolean = permissions.value.mayDeleteComment(comment.authorId)

    override suspend fun refresh() = repository.refreshComments(eventId, occurrence)

    override suspend fun add(body: String) = repository.addComment(eventId, occurrence, body)

    override suspend fun delete(commentId: String) = repository.deleteComment(eventId, occurrence, commentId)
}
