package com.nothomealone.tasks.rewards.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import com.nothomealone.resources.Res
import com.nothomealone.resources.rewards_mobile_points_undo_reason
import com.nothomealone.resources.rewards_toast_undo
import com.nothomealone.tasks.rewards.data.POINTS_REASON_MAX_LENGTH
import com.nothomealone.tasks.rewards.data.PointsTotal
import com.nothomealone.tasks.rewards.data.RewardsRepository
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.rememberResourceEnvironment

/** What an act on the points or rewards came to, for the snackbar and the panel it was done in. */
class RewardsAnswer(
    /** What it was done to: a reward's or purchase's id, [NEW_REWARD] or [POINTS_BY_HAND]. */
    val about: String,
    val notice: RewardsNotice,
    /** Takes it back; null for what can't be. */
    val onUndo: (() -> Unit)? = null,
)

/** Runs a Rewards screen's changes in its [scope], one at a time for each thing, and answers what came of them. */
internal class RewardsActs(
    private val repository: RewardsRepository,
    private val scope: CoroutineScope,
) {
    private val channel = Channel<RewardsAnswer>(Channel.UNLIMITED)
    private val running = MutableStateFlow<Set<String>>(emptySet())

    val answers: Flow<RewardsAnswer> = channel.receiveAsFlow()

    /** What is being acted on now, whose buttons wait. */
    val busy: StateFlow<Set<String>> = running.asStateFlow()

    fun act(
        about: String,
        action: suspend () -> RewardsAnswer,
    ) {
        if (about in running.value) return
        running.update { it + about }
        scope.launch {
            val answer =
                try {
                    action()
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: Exception) {
                    RewardsAnswer(about, RewardsNotice.Failed(error))
                } finally {
                    running.update { it - about }
                }
            channel.send(answer)
        }
    }

    /** Takes an act back, and says so only when that failed: the screen shows the rest. */
    fun undo(action: suspend () -> Unit) {
        scope.launch {
            try {
                action()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                channel.send(RewardsAnswer(UNDONE, RewardsNotice.Failed(error)))
            }
        }
    }

    /**
     * Adds [amount] points to [member], or takes them away below 0. The history keeps every change, so Undo is
     * the opposite change, which says what it undoes.
     */
    fun changePoints(
        member: PointsTotal,
        amount: Int,
        reason: String,
    ) = act(POINTS_BY_HAND) {
        repository.adjustPoints(member.memberId, amount, reason)
        RewardsAnswer(POINTS_BY_HAND, RewardsNotice.PointsChanged(amount, member.displayName)) {
            undo {
                val undone = getString(Res.string.rewards_mobile_points_undo_reason, reason).take(POINTS_REASON_MAX_LENGTH)
                repository.adjustPoints(member.memberId, -amount, undone)
            }
        }
    }

    private companion object {
        const val UNDONE = "undone"
    }
}

/** What [RewardsAnswer.about] and the busy ids hold while a new reward is made. */
internal const val NEW_REWARD = "new"

/** The same while points are added or taken away. */
internal const val POINTS_BY_HAND = "points"

/** What an act on the points or rewards came to. */
sealed interface RewardsNotice {
    /** [reward] bought: [waiting] for a Parent to hand it over, as a Child's purchase is, or given at once. */
    data class Bought(
        val reward: String,
        val waiting: Boolean,
    ) : RewardsNotice

    data class Given(
        val reward: String,
        val buyer: String,
    ) : RewardsNotice

    /** A purchase turned down, its [points] given back to [buyer]. */
    data class TurnedDown(
        val points: Int,
        val buyer: String,
    ) : RewardsNotice

    data class Added(
        val reward: String,
    ) : RewardsNotice

    data class Saved(
        val reward: String,
    ) : RewardsNotice

    data class Deleted(
        val reward: String,
    ) : RewardsNotice

    /** Points added to [member] by hand, or taken away below 0. */
    data class PointsChanged(
        val amount: Int,
        val member: String,
    ) : RewardsNotice

    /** The server refused it or couldn't be reached. */
    data class Failed(
        val cause: Exception,
    ) : RewardsNotice
}

/** Says each of [answers] on [snackbar], with Undo where it can be, and hands on those that went well. */
@Composable
internal fun RewardsAnswers(
    answers: Flow<RewardsAnswer>,
    snackbar: SnackbarHostState,
    onDone: (RewardsAnswer) -> Unit,
) {
    val environment = rememberResourceEnvironment()
    val currentOnDone by rememberUpdatedState(onDone)
    LaunchedEffect(answers, snackbar) {
        answers.collect { answer ->
            if (answer.notice !is RewardsNotice.Failed) currentOnDone(answer)
            launch {
                val undo = answer.onUndo
                val label = undo?.let { getString(environment, Res.string.rewards_toast_undo) }
                val result = snackbar.show(rewardsNoticeText(answer.notice).resolve(environment), actionLabel = label)
                if (result == SnackbarResult.ActionPerformed) undo?.invoke()
            }
        }
    }
}
