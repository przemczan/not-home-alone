package com.nothomealone.settings.updates

import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.NotSignedInException
import com.nothomealone.settings.updates.UpdateRunFollowState.Finished
import com.nothomealone.settings.updates.UpdateRunFollowState.Following
import com.nothomealone.settings.updates.UpdateRunFollowState.Lost
import io.ktor.http.Headers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.testTimeSource
import kotlinx.io.IOException
import kotlinx.serialization.SerializationException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlin.time.Instant

@OptIn(ExperimentalCoroutinesApi::class)
class UpdateRunFollowerTest {
    private fun run(
        state: UpdateRunState = UpdateRunState.Running,
        step: UpdateRunStep = UpdateRunStep.Installing,
        reason: UpdateRunReason? = null,
    ) = UpdateRun(
        requestId = "r1",
        fromVersion = "1.3.0",
        toVersion = "1.4.0",
        state = state,
        step = step,
        reason = reason,
        startedAt = Instant.parse("2026-12-18T10:00:00Z"),
        finishedAt = if (state == UpdateRunState.Running) null else Instant.parse("2026-12-18T10:03:00Z"),
    )

    private fun problem(status: Int) =
        ApiProblemException(ApiProblem(type = "about:blank", title = "Refused", status = status), Headers.Empty)

    /** Answers each poll with the next of [answers], a run or a failure thrown; the last one over and over. */
    private fun TestScope.follower(vararg answers: Any?): Pair<UpdateRunFollower, MutableList<Long>> {
        val polledAt = mutableListOf<Long>()
        var next = 0
        val follower =
            UpdateRunFollower(
                fetch = {
                    polledAt += currentTime
                    val answer = answers[minOf(next++, answers.lastIndex)]
                    if (answer is Throwable) throw answer
                    answer as UpdateRun?
                },
                timeSource = testTimeSource,
            )
        return follower to polledAt
    }

    @Test
    fun followsARunThroughTheRestartUntilItSucceeds() =
        runTest {
            val restarting = run(step = UpdateRunStep.Restarting)
            val succeeded = run(state = UpdateRunState.Succeeded, step = UpdateRunStep.Restarting)
            val (follower, polledAt) = follower(run(), restarting, IOException("gone"), IOException("gone"), succeeded)

            assertEquals(
                listOf(
                    Following(run(), serverAway = false),
                    Following(restarting, serverAway = false),
                    Following(restarting, serverAway = true),
                    Finished(succeeded),
                ),
                follower.follow().toList(),
            )
            assertEquals(listOf(0L, 2_000L, 4_000L, 6_000L, 8_000L), polledAt)
        }

    @Test
    fun aProxysBadGatewayOrUnavailableIsTheServerAway() =
        runTest {
            val succeeded = run(state = UpdateRunState.Succeeded)
            val (follower, _) = follower(run(), problem(502), problem(503), succeeded)

            assertEquals(
                listOf(Following(run(), serverAway = false), Following(run(), serverAway = true), Finished(succeeded)),
                follower.follow().toList(),
            )
        }

    @Test
    fun theServerAwayBeforeTheFirstAnswerHasNoRunYet() =
        runTest {
            val succeeded = run(state = UpdateRunState.Succeeded)
            val (follower, _) = follower(IOException("gone"), succeeded)

            assertEquals(listOf(Following(null, serverAway = true), Finished(succeeded)), follower.follow().toList())
        }

    @Test
    fun givesUpAfterTenMinutesAway() =
        runTest {
            val (follower, _) = follower(run(), IOException("gone"))

            assertEquals(
                listOf(Following(run(), serverAway = false), Following(run(), serverAway = true), Lost),
                follower.follow().toList(),
            )
            // Away from the poll at 2 s on; the first poll more than 10 minutes later gives up.
            assertEquals((2.seconds + 10.minutes + 2.seconds).inWholeMilliseconds, currentTime)
        }

    @Test
    fun anAnswerBetweenStartsTheTenMinutesAgain() =
        runTest {
            val away = Array<Any?>(280) { IOException("gone") }
            val succeeded = run(state = UpdateRunState.Succeeded)
            val (follower, _) = follower(run(), *away, run(), *away, succeeded)

            assertEquals(Finished(succeeded), follower.follow().toList().last())
        }

    @Test
    fun anotherProblemStopsFollowing() =
        runTest {
            val forbidden = problem(403)
            val (follower, polledAt) = follower(run(), forbidden)

            assertEquals(
                listOf(Following(run(), serverAway = false), UpdateRunFollowState.Failed(forbidden)),
                follower.follow().toList(),
            )
            assertEquals(2, polledAt.size)
        }

    @Test
    fun anAnswerTheAppCannotReadStopsFollowingRatherThanWaitingForARestart() =
        runTest {
            for (unreadable in listOf(SerializationException("not a run"), NotSignedInException(), IllegalStateException("odd"))) {
                val (follower, polledAt) = follower(run(), unreadable)

                assertEquals(
                    listOf(Following(run(), serverAway = false), UpdateRunFollowState.Failed(unreadable)),
                    follower.follow().toList(),
                )
                assertEquals(2, polledAt.size)
            }
        }

    @Test
    fun followsARollBackUntilItEnds() =
        runTest {
            val rollingBack = run(step = UpdateRunStep.RollingBack, reason = UpdateRunReason.Unhealthy)
            val rolledBack = run(state = UpdateRunState.RolledBack, step = UpdateRunStep.RollingBack, reason = UpdateRunReason.Unhealthy)
            val (follower, _) = follower(run(), rollingBack, rollingBack, rolledBack)

            assertEquals(
                listOf(Following(run(), serverAway = false), Following(rollingBack, serverAway = false), Finished(rolledBack)),
                follower.follow().toList(),
            )
        }

    @Test
    fun installsAnswerIsTheFirstAndThePollIsDueAnIntervalLater() =
        runTest {
            val downloading = run(step = UpdateRunStep.Downloading)
            val failed = run(state = UpdateRunState.Failed, step = UpdateRunStep.Checking, reason = UpdateRunReason.BadSignature)
            val (follower, polledAt) = follower(failed)

            assertEquals(listOf(Following(downloading, serverAway = false), Finished(failed)), follower.follow(downloading).toList())
            assertEquals(listOf(2_000L), polledAt)
        }

    @Test
    fun noRunOrARunAlreadyEndedFinishesAtOnce() =
        runTest {
            val succeeded = run(state = UpdateRunState.Succeeded)
            val (follower, polledAt) = follower(null)

            assertEquals(listOf<UpdateRunFollowState>(Finished(null)), follower.follow().toList())
            assertEquals(listOf<UpdateRunFollowState>(Finished(succeeded)), follower.follow(succeeded).toList())
            assertEquals(1, polledAt.size)
        }

    @Test
    fun followingAgainAfterLostStartsAnew() =
        runTest {
            val gone = IOException("gone")
            val answers = Array<Any?>(400) { gone }
            val succeeded = run(state = UpdateRunState.Succeeded)
            val (follower, _) = follower(*answers, succeeded)

            assertIs<Lost>(follower.follow().toList().last())
            assertEquals(listOf(Following(null, serverAway = true), Finished(succeeded)), follower.follow().toList())
        }
}
