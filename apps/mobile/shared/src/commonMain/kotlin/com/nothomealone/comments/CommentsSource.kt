package com.nothomealone.comments

import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import kotlinx.coroutines.flow.Flow
import kotlin.time.Instant

/** A comment on a task, an event or anything else a [CommentsSource] gives; whatever it is on. */
data class Comment(
    val id: String,
    /** The member who wrote it, removed or not. */
    val authorId: String,
    /** Plain text; a mention is the token `<@memberId>`. */
    val body: String,
    val createdAt: Instant,
)

/**
 * What one thing's comments come from, as the web's `CommentsSection` takes them (apps/web/src/shell/comments):
 * each module that has comments, tasks and the calendar, gives its own, and [CommentsThread] draws it.
 */
interface CommentsSource {
    /** The comments, oldest first. */
    val comments: Flow<LoadState<List<Comment>>>

    /** Who a new comment may mention, the author never among them; none for something only its owner sees. */
    val mentionCandidates: Flow<List<Member>>

    /** Whether the viewer may delete [comment]: its author, a Parent or an admin. */
    fun mayDelete(comment: Comment): Boolean

    suspend fun refresh()

    /**
     * Adds a comment of [body], its mentions as `<@memberId>` tokens. A refusal throws
     * [com.nothomealone.data.api.ApiProblemException], such as `unknown-mention` for a member gone since.
     */
    suspend fun add(body: String)

    suspend fun delete(commentId: String)
}
