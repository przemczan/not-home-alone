package com.nothomealone.comments

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.ui.mentions.MentionValue
import com.nothomealone.ui.mentions.storedText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** The longest comment the server takes (packages/contracts/src/mentions.ts). */
const val COMMENT_BODY_MAX_LENGTH = 2000

/**
 * One thing's comments, as the web's `CommentsSection` (design 9.6): [source]'s comments with their authors
 * named from [membersRepository], the composer's text, and the comment the member is asked to delete. A send
 * or a delete that fails is a [CommentsNotice], which the screen shows as a snackbar.
 */
class CommentsViewModel(
    private val source: CommentsSource,
    membersRepository: MembersRepository,
    session: StateFlow<SessionState>,
) : ViewModel() {
    private val composer = MutableStateFlow(ComposerState())
    private val noticeChannel = Channel<CommentsNotice>(Channel.BUFFERED)

    /** What a send or a delete ran into, once each. */
    val notices: Flow<CommentsNotice> = noticeChannel.receiveAsFlow()

    private val viewerId: Flow<String?> = session.map { (it as? SessionState.SignedIn)?.member?.id }.distinctUntilChanged()

    val uiState: StateFlow<CommentsUiState> =
        combine(source.comments, membersRepository.members, source.mentionCandidates, viewerId, composer, ::uiStateOf)
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), CommentsUiState())

    /** "Try again" on the comments. */
    suspend fun refresh() = source.refresh()

    fun mayDelete(comment: Comment): Boolean = source.mayDelete(comment)

    fun onValueChange(value: MentionValue) = composer.update { it.copy(value = value) }

    /**
     * Sends what the composer holds, its mentions as tokens, and empties it once the server took it, unless
     * the member typed on meanwhile.
     */
    fun send() {
        val state = composer.value
        if (state.sending || state.value.isBlank) return
        val body = storedText(state.value)
        if (body.length > COMMENT_BODY_MAX_LENGTH) {
            noticeChannel.trySend(CommentsNotice.Invalid)
            return
        }
        composer.update { it.copy(sending = true) }
        viewModelScope.launch {
            try {
                source.add(body)
                composer.update { if (it.value == state.value) it.copy(value = MentionValue()) else it }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                noticeChannel.send(sendNotice(failure))
            } finally {
                composer.update { it.copy(sending = false) }
            }
        }
    }

    /** Long-press's "Delete comment": asks first, for a comment the member may delete. */
    fun askDelete(comment: Comment) {
        if (source.mayDelete(comment)) composer.update { it.copy(confirmingDelete = comment) }
    }

    fun cancelDelete() = composer.update { it.copy(confirmingDelete = null) }

    /** The dialog's "Delete the comment". */
    fun confirmDelete() {
        val comment = composer.value.confirmingDelete ?: return
        composer.update { it.copy(confirmingDelete = null) }
        viewModelScope.launch {
            try {
                source.delete(comment.id)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                noticeChannel.send(deleteNotice(failure))
            }
        }
    }

    private fun uiStateOf(
        comments: LoadState<List<Comment>>,
        members: LoadState<List<Member>>,
        candidates: List<Member>,
        viewerId: String?,
        state: ComposerState,
    ) = CommentsUiState(
        // Comments wait for their authors' names, so none shows a stranger's for a moment.
        comments = if (members is LoadState.Loading && comments is LoadState.Content) LoadState.Loading else comments,
        members = (members as? LoadState.Content)?.data.orEmpty(),
        candidates = candidates,
        viewerId = viewerId,
        value = state.value,
        sending = state.sending,
        confirmingDelete = state.confirmingDelete,
    )

    private data class ComposerState(
        val value: MentionValue = MentionValue(),
        val sending: Boolean = false,
        val confirmingDelete: Comment? = null,
    )

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class CommentsUiState(
    val comments: LoadState<List<Comment>> = LoadState.Loading,
    /** Every member, removed ones too, who the comments' authors and mentions are named by. */
    val members: List<Member> = emptyList(),
    /** Who the composer may mention. */
    val candidates: List<Member> = emptyList(),
    val viewerId: String? = null,
    val value: MentionValue = MentionValue(),
    val sending: Boolean = false,
    /** The comment the delete dialog asks about; null while it is closed. */
    val confirmingDelete: Comment? = null,
) {
    val canSend: Boolean get() = !sending && !value.isBlank
}

/** Why a send or a delete failed, as the web's comments section says it. */
enum class CommentsNotice {
    /** Too long, or empty: the server's `validation-failed`. */
    Invalid,

    /** A mention of someone no longer in the family: `unknown-mention`. */
    UnknownMention,
    SendFailed,

    /** Not the member's to delete: `forbidden`. */
    Forbidden,
    DeleteFailed,

    /** The server couldn't be reached. */
    Unreachable,
}

private fun sendNotice(failure: Exception): CommentsNotice =
    when ((failure as? ApiProblemException)?.problem?.type) {
        null -> CommentsNotice.Unreachable
        CommentProblems.VALIDATION_FAILED -> CommentsNotice.Invalid
        CommentProblems.UNKNOWN_MENTION -> CommentsNotice.UnknownMention
        else -> CommentsNotice.SendFailed
    }

private fun deleteNotice(failure: Exception): CommentsNotice =
    when ((failure as? ApiProblemException)?.problem?.type) {
        null -> CommentsNotice.Unreachable
        CommentProblems.FORBIDDEN -> CommentsNotice.Forbidden
        else -> CommentsNotice.DeleteFailed
    }

/** The problem types a comment's send or delete answers (packages/contracts/src/problem.ts). */
object CommentProblems {
    const val VALIDATION_FAILED = "/problems/validation-failed"
    const val UNKNOWN_MENTION = "/problems/unknown-mention"
    const val FORBIDDEN = "/problems/forbidden"
}
