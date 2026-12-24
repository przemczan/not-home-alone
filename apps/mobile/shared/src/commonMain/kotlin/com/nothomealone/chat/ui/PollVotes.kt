package com.nothomealone.chat.ui

import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.Message
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.di.AppScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * The member's votes in a conversation's polls. Each shows at once ([withVotes]) and is sent after the one before
 * it, with every option chosen, so quick taps end as the last one left them. One that fails is put back, with a
 * [ChatNotice.VoteFailed], or a [ChatNotice.PollClosedMeanwhile] when the poll was closed.
 */
class PollVotes(
    private val conversationId: String,
    private val repository: ChatRepository,
    private val appScope: AppScope,
    private val onNotice: suspend (ChatNotice) -> Unit,
) {
    /** One tap's whole vote, told apart from another tap's of the same options. */
    class Vote(
        val memberId: String,
        val optionIds: Set<String>,
    )

    private val votesOnTheWay = MutableStateFlow<Map<String, Vote>>(emptyMap())
    private val sending = Mutex()

    /** The last vote in each poll, by its message's id, until the loaded messages hold it. */
    val onTheWay: StateFlow<Map<String, Vote>> = votesOnTheWay.asStateFlow()

    /** A tap on an option of the [message]'s poll: votes for it, or takes that back. */
    fun onVote(
        message: Message,
        memberId: String,
        optionId: String,
    ) {
        val poll = message.withVote(votesOnTheWay.value[message.id]).poll ?: return
        if (!poll.can.vote) return
        val vote = Vote(memberId, poll.voteAfterTap(memberId, optionId))
        votesOnTheWay.update { it + (message.id to vote) }
        // Sent even if the member leaves the chat right after the tap.
        appScope.launch {
            try {
                sending.withLock {
                    // Put back meanwhile, as the poll was closed.
                    if (message.id !in votesOnTheWay.value) return@launch
                    repository.voteInPoll(conversationId, message.id, vote.optionIds)
                }
                // Until the messages are loaded with it, the vote would go and come back.
                if (votesOnTheWay.value[message.id] === vote) repository.refreshMessages(conversationId)
                settle(message.id, vote)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                if (exception.isPollClosed) {
                    votesOnTheWay.update { it - message.id }
                    onNotice(ChatNotice.PollClosedMeanwhile)
                } else {
                    settle(message.id, vote)
                    onNotice(ChatNotice.VoteFailed)
                }
                // Refused, the poll isn't as it was shown.
                if (exception is ApiProblemException) repository.refreshMessages(conversationId)
            }
        }
    }

    /** What the server says counts again, unless the member voted anew meanwhile. */
    private fun settle(
        messageId: String,
        vote: Vote,
    ) = votesOnTheWay.update { if (it[messageId] === vote) it - messageId else it }
}

/** The messages with the member's [votes] on the way. */
internal fun ConversationMessages.withVotes(votes: Map<String, PollVotes.Vote>): ConversationMessages =
    if (votes.isEmpty()) this else copy(messages = messages.map { it.withVote(votes[it.id]) })

private fun Message.withVote(vote: PollVotes.Vote?): Message {
    // A poll closed meanwhile shows its result as it is.
    val open = poll?.takeUnless { it.closed }
    return if (vote == null || open == null) this else copy(poll = open.withVote(vote.memberId, vote.optionIds))
}

private val Exception.isPollClosed: Boolean get() = (this as? ApiProblemException)?.problem?.type == POLL_CLOSED_PROBLEM

/** As the server's (packages/contracts/src/problem.ts). */
internal const val POLL_CLOSED_PROBLEM = "/problems/poll-closed"
