package com.nothomealone.chat

import com.nothomealone.chat.ChatStates.ANNA
import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.ChatStates.OLA
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.Poll
import com.nothomealone.chat.data.PollCan
import com.nothomealone.chat.data.PollChoice
import com.nothomealone.chat.data.PollKind
import com.nothomealone.chat.data.PollOption
import com.nothomealone.chat.ui.ChatNotice
import com.nothomealone.chat.ui.ConversationViewModel
import com.nothomealone.chat.ui.POLL_CLOSED_PROBLEM
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import io.ktor.http.Headers
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import java.io.IOException
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals

/** The member's votes in a poll of Ola's, "a" with her vote and "b" without any, and closing it. */
@OptIn(ExperimentalCoroutinesApi::class)
class PollVotingTest {
    private val repository = FakeChatRepository()

    @BeforeTest
    fun setMain() = Dispatchers.setMain(UnconfinedTestDispatcher())

    @AfterTest
    fun reset() = Dispatchers.resetMain()

    private fun TestScope.model(several: Boolean = false): ConversationViewModel {
        val poll =
            Poll(
                kind = PollKind.Text,
                several = several,
                options =
                    listOf(
                        PollOption("a", PollChoice.Words("Pizza"), listOf(OLA)),
                        PollOption("b", PollChoice.Words("Sushi"), emptyList()),
                    ),
                closed = false,
                can = PollCan(vote = true, close = true),
            )
        updateMessages { it + ChatStates.message("p1", OLA, "Dinner?", "2026-12-16T09:30:00Z").copy(poll = poll) }
        val scope = CoroutineScope(backgroundScope.coroutineContext + UnconfinedTestDispatcher(testScheduler))
        val model = ConversationFixture.viewModel(scope, repository)
        scope.launch { model.uiState.collect {} }
        repository.calls.clear()
        return model
    }

    private fun updateMessages(change: (List<Message>) -> List<Message>) =
        repository.messagesState(GENERAL).update { state ->
            val loaded = (state as LoadState.Content).data
            state.copy(data = loaded.copy(messages = change(loaded.messages)))
        }

    private val ConversationViewModel.pollMessage: Message
        get() = (uiState.value.messages as LoadState.Content).data.messages.first { it.id == "p1" }

    private fun ConversationViewModel.tap(optionId: String) = onVote(pollMessage, optionId)

    private val ConversationViewModel.chosen: Set<String>? get() = pollMessage.poll?.chosenBy(ANNA)

    private val votesSent get() = repository.calls.filter { it.startsWith("voteInPoll") }

    @Test
    fun aTapVotesAnotherChangesTheVoteAndTheSameTakesItBack() =
        runTest {
            val model = model()

            model.tap("a")
            assertEquals(setOf("a"), model.chosen)
            model.tap("b")
            assertEquals(setOf("b"), model.chosen)
            model.tap("b")

            assertEquals(emptySet(), model.chosen)
            assertEquals(listOf("voteInPoll p1 a", "voteInPoll p1 b", "voteInPoll p1"), votesSent)
        }

    @Test
    fun quickTapsShowAtOnceAndAreSentOneAfterAnotherWithTheWholeVote() =
        runTest {
            val model = model(several = true)
            val answer = CompletableDeferred<Unit>()
            repository.onVote = { answer.await() }

            model.tap("a")
            model.tap("b")
            assertEquals(setOf("a", "b"), model.chosen)
            assertEquals(listOf("voteInPoll p1 a"), votesSent)

            answer.complete(Unit)
            assertEquals(listOf("voteInPoll p1 a", "voteInPoll p1 a,b"), votesSent)
            assertEquals(setOf("a", "b"), model.chosen)
        }

    @Test
    fun aVoteThatFailsIsPutBack() =
        runTest {
            val model = model()
            repository.failure = IOException("No route")

            model.tap("b")

            assertEquals(emptySet(), model.chosen)
            assertEquals(ChatNotice.VoteFailed, model.notices.first())
        }

    @Test
    fun aVoteInAPollClosedMeanwhileSaysSoAndLoadsThePollAgain() =
        runTest {
            val model = model()
            repository.failure =
                ApiProblemException(ApiProblem(type = POLL_CLOSED_PROBLEM, title = "Closed", status = 409), Headers.Empty)

            model.tap("b")

            assertEquals(emptySet(), model.chosen)
            assertEquals(ChatNotice.PollClosedMeanwhile, model.notices.first())
            assertEquals(listOf("voteInPoll p1 b", "refreshMessages $GENERAL"), repository.calls)
        }

    @Test
    fun aVoteRefusedForAnotherReasonIsPutBackAndLoadsThePollAgain() =
        runTest {
            val model = model()
            repository.failure = ApiProblemException(ApiProblem(type = "about:blank", title = "Forbidden", status = 403), Headers.Empty)

            model.tap("b")

            assertEquals(emptySet(), model.chosen)
            assertEquals(ChatNotice.VoteFailed, model.notices.first())
            assertEquals(listOf("voteInPoll p1 b", "refreshMessages $GENERAL"), repository.calls)
        }

    @Test
    fun closingAPollShownMarksTheChatReadAgain() =
        runTest {
            val model = model()
            model.onResumed()
            assertEquals(listOf("markRead $GENERAL p1"), repository.calls)

            model.onClosePoll(model.pollMessage)

            assertEquals(true, model.pollMessage.poll?.closed)
            assertEquals(listOf("markRead $GENERAL p1", "closePoll p1", "markRead $GENERAL p1"), repository.calls)
        }
}
