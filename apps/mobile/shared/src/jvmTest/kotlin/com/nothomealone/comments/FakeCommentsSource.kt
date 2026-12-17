package com.nothomealone.comments

import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.time.Instant

/**
 * A [CommentsSource] in memory: [comments] loaded at once, [candidates] to mention, and the viewer
 * [viewerId] who may delete their own comments, or every one when [moderator]. A send appends the comment as
 * the viewer's, unless [addFailure] is set, which it throws instead; [deleteFailure] likewise for a delete.
 * [added] and [deleted] record what was asked.
 */
class FakeCommentsSource(
    comments: List<Comment> = emptyList(),
    candidates: List<Member> = emptyList(),
    val viewerId: String? = null,
    var moderator: Boolean = false,
) : CommentsSource {
    val state = MutableStateFlow<LoadState<List<Comment>>>(LoadState.Content(comments, LOADED_AT))
    val candidatesState = MutableStateFlow(candidates)
    var addFailure: Exception? = null
    var deleteFailure: Exception? = null
    val added = mutableListOf<String>()
    val deleted = mutableListOf<String>()
    var refreshes = 0
        private set

    override val comments: Flow<LoadState<List<Comment>>> = state

    override val mentionCandidates: Flow<List<Member>> = candidatesState

    override fun mayDelete(comment: Comment): Boolean = moderator || comment.authorId == viewerId

    override suspend fun refresh() {
        refreshes++
    }

    override suspend fun add(body: String) {
        added += body
        addFailure?.let { throw it }
        val comment = Comment(id = "new-${added.size}", authorId = viewerId.orEmpty(), body = body, createdAt = LOADED_AT)
        state.value = LoadState.Content(current() + comment, LOADED_AT)
    }

    override suspend fun delete(commentId: String) {
        deleted += commentId
        deleteFailure?.let { throw it }
        state.value = LoadState.Content(current().filterNot { it.id == commentId }, LOADED_AT)
    }

    private fun current(): List<Comment> = (state.value as? LoadState.Content)?.data.orEmpty()

    companion object {
        val LOADED_AT: Instant = Instant.parse("2026-12-14T19:30:00Z")
    }
}
