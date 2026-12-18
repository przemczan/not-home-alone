package com.nothomealone.settings.updates

import com.nothomealone.data.api.ApiProblemException
import io.ktor.util.network.UnresolvedAddressException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flow
import kotlinx.io.IOException
import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlin.time.TimeMark
import kotlin.time.TimeSource

/** How a run stands as [UpdateRunFollower] follows it. */
sealed interface UpdateRunFollowState {
    /**
     * The run goes on: [run] is the last answer, null when the server went away before the first. While
     * [serverAway], the server restarts and answers nothing, or its proxy a 502 or 503, and [run] is the last
     * answer from before.
     */
    data class Following(
        val run: UpdateRun?,
        val serverAway: Boolean,
    ) : UpdateRunFollowState

    /**
     * The run ended, with [run]'s state (null only if the server answers no run): the overview is then loaded
     * again, as it has another version running, or the run's result.
     */
    data class Finished(
        val run: UpdateRun?,
    ) : UpdateRunFollowState

    /** The server went away and didn't come back within [UpdateRunFollower.RESTART_LIMIT]; following again tries anew. */
    data object Lost : UpdateRunFollowState

    /**
     * The server refused to answer other than restarting, or answered what the app can't read, such as after a
     * sign-out; following again tries anew.
     */
    data class Failed(
        val cause: Exception,
    ) : UpdateRunFollowState
}

/**
 * Follows an update run as the web's apps/web/src/api/updates.ts does: asks [fetch] every [POLL_INTERVAL] while the
 * run runs (rolling back included) and through the restart, while the server answers nothing at all or its proxy
 * answers 502 or 503, for up to [RESTART_LIMIT], measured on [timeSource].
 */
class UpdateRunFollower(
    private val fetch: suspend () -> UpdateRun?,
    private val timeSource: TimeSource = TimeSource.Monotonic,
) {
    /**
     * Follows the run from [initial], Install update's answer, whose first poll is due an interval later; or, without
     * one, from a first poll at once, as when the screen opens on a run already going. Ends with [UpdateRunFollowState.Finished],
     * [UpdateRunFollowState.Lost] or [UpdateRunFollowState.Failed]; each collection follows anew, as "Try again" does.
     */
    fun follow(initial: UpdateRun? = null): Flow<UpdateRunFollowState> =
        flow {
            var last = initial
            var awaySince: TimeMark? = null
            if (initial != null) {
                if (initial.state != UpdateRunState.Running) {
                    emit(UpdateRunFollowState.Finished(initial))
                    return@flow
                }
                emit(UpdateRunFollowState.Following(initial, serverAway = false))
                delay(POLL_INTERVAL)
            }
            while (true) {
                val answer =
                    try {
                        Result.success(fetch())
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (failure: Exception) {
                        Result.failure(failure)
                    }
                val failure = answer.exceptionOrNull()
                if (failure == null) {
                    awaySince = null
                    last = answer.getOrNull()
                    if (last?.state != UpdateRunState.Running) {
                        emit(UpdateRunFollowState.Finished(last))
                        return@flow
                    }
                    emit(UpdateRunFollowState.Following(last, serverAway = false))
                } else {
                    if (!isRestarting(failure)) {
                        emit(UpdateRunFollowState.Failed(failure as Exception))
                        return@flow
                    }
                    val since = awaySince ?: timeSource.markNow().also { awaySince = it }
                    if (since.elapsedNow() > RESTART_LIMIT) {
                        emit(UpdateRunFollowState.Lost)
                        return@flow
                    }
                    emit(UpdateRunFollowState.Following(last, serverAway = true))
                }
                delay(POLL_INTERVAL)
            }
        }.distinctUntilChanged()

    companion object {
        /** How often a run is asked after while it runs. */
        val POLL_INTERVAL: Duration = 2.seconds

        /** How long the server may stay away while a run restarts it before following gives up. */
        val RESTART_LIMIT: Duration = 10.minutes

        /**
         * The server restarting: no answer at all (a lost connection, as an upload's pause tells it), or the proxy in
         * front of it answering for it. Anything else, such as an answer the app can't read, isn't the restart.
         */
        private fun isRestarting(failure: Throwable): Boolean =
            when (failure) {
                is IOException, is UnresolvedAddressException -> true
                is ApiProblemException -> failure.problem.status == 502 || failure.problem.status == 503
                else -> false
            }
    }
}
