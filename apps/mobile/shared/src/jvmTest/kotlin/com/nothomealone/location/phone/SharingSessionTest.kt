package com.nothomealone.location.phone

import com.nothomealone.api.models.SetLocationPhoneStateRequest
import com.nothomealone.api.models.UploadLocationPositions200Response
import com.nothomealone.api.models.UploadLocationPositions200ResponseRefusedInner
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.platform.JvmNetworkMonitor
import io.ktor.http.Headers
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import java.io.IOException
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlin.time.Instant

@OptIn(ExperimentalCoroutinesApi::class)
class SharingSessionTest {
    /** A session on fakes, on the test's virtual time. */
    private class Rig(
        scope: TestScope,
        batches: Boolean = true,
    ) {
        val clock = scope.virtualClock()
        val source = FakeLocationSource(batches)
        val movement = FakeMovementDetector()
        val phoneLocation = FakePhoneLocationMonitor()
        val queue = FakeLocationQueueDao()
        val api = FakeLocationPhoneApi()
        val journal = RecordingJournal()
        val network = JvmNetworkMonitor()
        val sessionState = MutableStateFlow<SessionState>(signedInAs())
        val liveRequests = LiveRequests(clock)

        /** What the [SharingCheck] answers, or throws; each call counted in [checks]. */
        var verdict: () -> SharingVerdict = { SharingVerdict.Send(PhoneUse.Sharing()) }
        val recheck = SharingRecheck()
        var checks = 0
        private var ids = 0
        val session =
            SharingSession(
                source = source,
                movement = movement,
                battery = { 64 },
                phoneLocation = phoneLocation,
                queue = queue,
                uploader = PositionUploader(api),
                sharingCheck = {
                    checks++
                    verdict()
                },
                recheck = recheck,
                phoneState = PhoneStateReporter(api, sessionState, journal, clock),
                liveRequests = liveRequests,
                networkMonitor = network,
                session = sessionState,
                journal = journal,
                clock = clock,
                newId = { "id-${++ids}" },
                random = NoJitter,
            )

        val uploaded get() = api.uploads.map { request -> request.positions.map { it.id } }

        fun queued(
            count: Int,
            at: Instant = START,
        ) = (1..count).map { index ->
            QueuedPositionEntity("q$index", 52.0, 21.0, 10.0, at.toEpochMilliseconds() + index, LocationMode.Still.wire, null, null)
        }
    }

    /** Each wait is half its step, as a random part of the other half is none. */
    private object NoJitter : Random() {
        override fun nextBits(bitCount: Int) = 0
    }

    private fun TestScope.started(rig: Rig): Deferred<StopReason> = async { rig.session.run() }.also { runCurrent() }

    private suspend fun TestScope.deliver(
        rig: Rig,
        metresNorth: Double = 0.0,
    ) {
        rig.source.deliver(fix(rig.clock.now(), metresNorth))
        runCurrent()
    }

    private fun TestScope.after(duration: Duration) {
        advanceTimeBy(duration)
        runCurrent()
    }

    private fun problem(
        status: Int,
        type: String,
    ) = ApiProblemException(ApiProblem(type = type, title = "Problem", status = status), Headers.Empty)

    @Test
    fun queuesEachFixWithItsOwnIdModeAndBatteryAndSendsEveryTwoMinutesWhileMoving() =
        runTest {
            val rig = Rig(this)
            val run = started(rig)
            assertEquals(LocationTuning.moving, rig.source.active.value)

            deliver(rig)
            after(1.minutes)
            deliver(rig, metresNorth = 60.0)
            assertEquals(emptyList(), rig.uploaded)

            after(1.minutes)
            assertEquals(listOf(listOf("id-1", "id-2")), rig.uploaded)
            val first =
                rig.api.uploads
                    .single()
                    .positions
                    .first()
            assertEquals("moving", first.mode.value)
            // Nothing told yet whether the phone moves.
            assertEquals(null, first.moving)
            assertEquals(64, first.batteryPercent)
            assertEquals(START, first.recordedAt)
            assertEquals(0, rig.queue.count())
            run.cancel()
        }

    @Test
    fun sendsWhatWaitedAtOnceWhenMovingBeginsInBatchesOldestFirst() =
        runTest {
            val rig = Rig(this)
            rig.queue.add(rig.queued(150), LocationTuning.QUEUE_CAP)

            val run = started(rig)

            assertEquals(listOf(100, 50), rig.api.uploads.map { it.positions.size })
            assertEquals("q1", rig.uploaded.first().first())
            assertEquals("q150", rig.uploaded.last().last())
            run.cancel()
        }

    @Test
    fun goesStillAfterFiveMinutesInOnePlaceAndSendsEachDelivery() =
        runTest {
            val rig = Rig(this)
            val run = started(rig)
            deliver(rig)
            after(2.minutes)
            after(LocationTuning.stillAfter - 2.minutes)

            assertEquals(LocationMode.Still, rig.session.mode.value)
            assertEquals(LocationTuning.still, rig.source.active.value)
            val before = rig.api.uploads.size
            deliver(rig)
            assertEquals(before + 1, rig.api.uploads.size)
            assertEquals(
                "still",
                rig.api.uploads
                    .last()
                    .positions
                    .single()
                    .mode.value,
            )

            // Movement brings moving mode back, which sends what waits at once.
            rig.queue.add(rig.queued(1), LocationTuning.QUEUE_CAP)
            rig.movement.signals.emit(MovementSignal.Started)
            runCurrent()
            assertEquals(LocationMode.Moving, rig.session.mode.value)
            assertEquals(LocationTuning.moving, rig.source.active.value)
            assertEquals(before + 2, rig.api.uploads.size)
            run.cancel()
        }

    @Test
    fun withoutBatchingStillModeAsksForAFreshFixEachInterval() =
        runTest {
            val rig = Rig(this, batches = false)
            rig.source.freshFix = { fix(rig.clock.now()) }
            val run = started(rig)
            after(LocationTuning.stillAfter)
            assertEquals(LocationMode.Still, rig.session.mode.value)
            assertEquals(null, rig.source.active.value)

            after(LocationTuning.still.interval)

            assertEquals(listOf(LocationAccuracy.Balanced), rig.source.freshFixRequests)
            assertEquals(1, rig.api.uploads.size)
            run.cancel()
        }

    @Test
    fun locateNowGoesLiveSendingEachFixUntilFiveMinutesAfter() =
        runTest {
            val rig = Rig(this)
            val run = started(rig)
            deliver(rig)

            rig.liveRequests.locateNow()
            runCurrent()

            assertEquals(LocationMode.Live, rig.session.mode.value)
            assertEquals(LocationTuning.live, rig.source.active.value)
            // Live mode began: what waited goes at once, then each fix as it comes.
            assertEquals(listOf(listOf("id-1")), rig.uploaded)
            after(1.minutes)
            deliver(rig, metresNorth = 150.0)
            assertEquals(listOf(listOf("id-1"), listOf("id-2")), rig.uploaded)

            // Back to the mode before: moving, as the phone moved a minute ago.
            after(LocationTuning.liveFor - 1.minutes - 1.seconds)
            assertEquals(LocationMode.Live, rig.session.mode.value)
            after(1.seconds)
            assertEquals(LocationMode.Moving, rig.session.mode.value)
            run.cancel()
        }

    @Test
    fun aLocateNowAskedBeforeTheServiceStartedGoesLive() =
        runTest {
            val rig = Rig(this)
            rig.liveRequests.locateNow()

            val run = started(rig)

            assertEquals(LocationMode.Live, rig.session.mode.value)
            run.cancel()
        }

    @Test
    fun anAnswerSayingWatchedGoesLive() =
        runTest {
            val rig = Rig(this)
            rig.api.upload = { stored(watched = true) }
            val run = started(rig)
            deliver(rig)

            after(LocationTuning.movingSendInterval)

            assertEquals(LocationMode.Live, rig.session.mode.value)
            run.cancel()
        }

    @Test
    fun aRetryBacksOffFromFifteenSecondsAndAReconnectSendsAtOnce() =
        runTest {
            val rig = Rig(this)
            rig.api.upload = { throw IOException("No route to host") }
            val run = started(rig)
            rig.liveRequests.locateNow()
            runCurrent()
            deliver(rig)
            assertEquals(1, rig.api.uploads.size)

            // Without jitter the first wait is 7.5 seconds; fixes meanwhile don't cut it short.
            after(7.seconds)
            deliver(rig)
            assertEquals(1, rig.api.uploads.size)
            after(1.seconds)
            assertEquals(2, rig.api.uploads.size)
            // The next is twice as long.
            after(14.seconds)
            assertEquals(2, rig.api.uploads.size)
            after(1.seconds)
            assertEquals(3, rig.api.uploads.size)

            // Offline it doesn't try; back online it sends at once.
            rig.network.network.value = null
            after(1.minutes)
            val offline = rig.api.uploads.size
            rig.api.upload = { stored() }
            rig.network.network.value = "wifi"
            runCurrent()
            assertEquals(offline + 1, rig.api.uploads.size)
            assertEquals(0, rig.queue.count())
            run.cancel()
        }

    @Test
    fun aMalformedBatchIsDroppedAndTheRestGoes() =
        runTest {
            val rig = Rig(this)
            rig.queue.add(rig.queued(150), LocationTuning.QUEUE_CAP)
            var first = true
            rig.api.upload = {
                if (first) {
                    first = false
                    throw problem(422, "/problems/validation-failed")
                }
                stored()
            }

            val run = started(rig)

            assertEquals(listOf(100, 50), rig.api.uploads.map { it.positions.size })
            assertEquals(0, rig.queue.count())
            assertEquals(listOf(100), rig.journal.of<JournalEvent.Dropped>().map { it.count })
            run.cancel()
        }

    @Test
    fun refusedPositionsAreLoggedAndLeaveTheQueue() =
        runTest {
            val rig = Rig(this)
            rig.queue.add(rig.queued(2), LocationTuning.QUEUE_CAP)
            rig.api.upload = {
                UploadLocationPositions200Response(
                    refused =
                        listOf(
                            UploadLocationPositions200ResponseRefusedInner(
                                "q1",
                                UploadLocationPositions200ResponseRefusedInner.Reason.tooMinusOld,
                            ),
                        ),
                    watched = false,
                    sharing = UploadLocationPositions200Response.Sharing.on,
                )
            }

            val run = started(rig)

            assertEquals(0, rig.queue.count())
            assertEquals(listOf(mapOf("q1" to "too-old")), rig.journal.of<JournalEvent.Refused>().map { it.reasons })
            run.cancel()
        }

    @Test
    fun stopsWithTheQueueClearedWhenSharingPausedOrOffNoEditOrTheModuleSwitchedOff() =
        runTest {
            val answers: List<Pair<() -> UploadLocationPositions200Response, StopReason>> =
                listOf(
                    { stored(sharing = UploadLocationPositions200Response.Sharing.paused) } to StopReason.SharingPaused,
                    { stored(sharing = UploadLocationPositions200Response.Sharing.off) } to StopReason.SharingOff,
                    { throw problem(403, "/problems/module-permission-too-low") } to StopReason.NoEdit,
                    { throw problem(404, "/problems/module-switched-off") } to StopReason.ModuleSwitchedOff,
                )
            for ((answer, reason) in answers) {
                val rig = Rig(this)
                rig.queue.add(rig.queued(150), LocationTuning.QUEUE_CAP)
                rig.api.upload = { answer() }

                val run = started(rig)

                assertEquals(reason, run.await())
                assertEquals(1, rig.api.uploads.size)
                assertEquals(0, rig.queue.count(), "$reason")
                assertEquals(
                    reason.name,
                    rig.journal
                        .of<JournalEvent.ServiceStopped>()
                        .single()
                        .reason,
                )
            }
        }

    @Test
    fun anAnswerSayingPausedAsksTheCheckOnceMoreForWhenThePauseEnds() =
        runTest {
            val rig = Rig(this)
            rig.queue.add(rig.queued(1), LocationTuning.QUEUE_CAP)
            rig.api.upload = { stored(sharing = UploadLocationPositions200Response.Sharing.paused) }

            assertEquals(StopReason.SharingPaused, started(rig).await())
            // Once before sending, and once for the end the answer doesn't carry, which the server's check keeps.
            assertEquals(2, rig.checks)
        }

    @Test
    fun sendsNothingAndStopsWithTheQueueClearedWhenTheCheckSaysItMayNotShare() =
        runTest {
            for (reason in listOf(StopReason.SharedDevice, StopReason.SharingPaused, StopReason.SharingOff)) {
                val rig = Rig(this)
                rig.queue.add(rig.queued(3), LocationTuning.QUEUE_CAP)
                rig.verdict = { SharingVerdict.Stop(reason) }

                assertEquals(reason, started(rig).await())
                assertEquals(emptyList(), rig.api.uploads, "$reason")
                assertEquals(0, rig.queue.count(), "$reason")
            }
        }

    @Test
    fun aCheckThatFailsIsRetriedAndAsksOnceARun() =
        runTest {
            val rig = Rig(this)
            rig.queue.add(rig.queued(1), LocationTuning.QUEUE_CAP)
            rig.verdict = { throw IOException("No route to host") }
            val run = started(rig)
            assertEquals(emptyList(), rig.api.uploads)

            rig.verdict = { SharingVerdict.Send(PhoneUse.Sharing()) }
            after(8.seconds)
            assertEquals(listOf(listOf("q1")), rig.uploaded)

            deliver(rig)
            after(LocationTuning.movingSendInterval)
            assertEquals(2, rig.api.uploads.size)
            assertEquals(2, rig.checks)
            run.cancel()
        }

    @Test
    fun sharingThatStopsElsewhereGoesOnForOwnRemindersWithTheQueueCleared() =
        runTest {
            val rig = Rig(this)
            rig.queue.add(rig.queued(150), LocationTuning.QUEUE_CAP)
            rig.api.upload = { stored(sharing = UploadLocationPositions200Response.Sharing.off, sendForOwnReminders = true) }
            val run = started(rig)

            assertFalse(run.isCompleted)
            assertEquals(PhoneUse.Private(setOf(PrivatePurpose.OwnReminders)), rig.session.use.value)
            // The other 50 were taken while sharing, so they never go.
            assertEquals(1, rig.api.uploads.size)
            assertEquals(0, rig.queue.count())

            deliver(rig)
            after(LocationTuning.movingSendInterval)
            assertEquals(listOf("id-1"), rig.uploaded.last())

            rig.api.upload = { stored(sharing = UploadLocationPositions200Response.Sharing.off) }
            deliver(rig)
            after(LocationTuning.movingSendInterval)
            assertEquals(StopReason.SharingOff, run.await())
        }

    @Test
    fun goesOnForConnectionsAloneOnceSharingAndOwnRemindersNeedNothing() =
        runTest {
            val rig = Rig(this)
            rig.verdict = { SharingVerdict.Send(PhoneUse.Private(PrivatePurpose.entries.toSet())) }
            val off = UploadLocationPositions200Response.Sharing.off
            // A purpose this app doesn't know is ignored.
            rig.api.upload = { stored(sharing = off, sendForOwnReminders = false, sendFor = listOf("connections", "later")) }
            val run = started(rig)

            deliver(rig)
            after(LocationTuning.movingSendInterval)
            assertEquals(1, rig.api.uploads.size)
            assertEquals(PhoneUse.Private(setOf(PrivatePurpose.Connections)), rig.session.use.value)

            rig.api.upload = { stored(sharing = off, sendForOwnReminders = false, sendFor = emptyList()) }
            deliver(rig)
            after(LocationTuning.movingSendInterval)
            assertEquals(StopReason.SharingOff, run.await())
        }

    @Test
    fun aPauseSetElsewhereEndsARunForOwnRemindersOnceItsEndIsRead() =
        runTest {
            val rig = Rig(this)
            rig.verdict = { SharingVerdict.Send(PhoneUse.Private(setOf(PrivatePurpose.OwnReminders), oneSwitch = true)) }
            rig.api.upload = {
                stored(
                    sharing = UploadLocationPositions200Response.Sharing.paused,
                    sendFor = emptyList(),
                    location = UploadLocationPositions200Response.Location.paused,
                )
            }
            val run = started(rig)
            assertEquals(1, rig.checks)

            deliver(rig)
            after(LocationTuning.movingSendInterval)

            assertEquals(StopReason.SharingPaused, run.await())
            assertEquals(2, rig.checks)
            assertEquals(0, rig.queue.count())
        }

    @Test
    fun whatItSendsForBesideSharingFollowsTheAnswersOfAServerWithTheSwitch() =
        runTest {
            val on = UploadLocationPositions200Response.Location.on
            for ((location, also) in listOf(on to setOf(PrivatePurpose.Connections), null to emptySet())) {
                val rig = Rig(this)
                rig.queue.add(rig.queued(1), LocationTuning.QUEUE_CAP)
                rig.api.upload = { stored(sendFor = listOf("connections"), location = location) }
                val run = started(rig)

                assertEquals(PhoneUse.Sharing(also), rig.session.use.value)
                run.cancel()
            }
        }

    @Test
    fun aRunForOwnRemindersAloneSendsNothingQueuedBeforeIt() =
        runTest {
            val rig = Rig(this)
            rig.queue.add(rig.queued(3), LocationTuning.QUEUE_CAP)
            rig.verdict = { SharingVerdict.Send(PhoneUse.Private(setOf(PrivatePurpose.OwnReminders))) }
            val run = started(rig)

            assertEquals(emptyList(), rig.api.uploads)
            assertEquals(0, rig.queue.count())
            run.cancel()
        }

    @Test
    fun checksAgainBeforeItSendsOnWhenAskedAndStopsWhenNothingNeedsIt() =
        runTest {
            val rig = Rig(this)
            rig.verdict = { SharingVerdict.Send(PhoneUse.Private(setOf(PrivatePurpose.OwnReminders))) }
            val run = started(rig)

            rig.verdict = { SharingVerdict.Send(PhoneUse.Sharing()) }
            rig.recheck.ask()
            runCurrent()
            assertEquals(PhoneUse.Sharing(), rig.session.use.value)

            deliver(rig)
            rig.verdict = { SharingVerdict.Stop(StopReason.SharingOff) }
            rig.recheck.ask()
            assertEquals(StopReason.SharingOff, run.await())
            assertEquals(emptyList(), rig.api.uploads)
            assertEquals(0, rig.queue.count())
        }

    @Test
    fun a401StopsAndKeepsTheQueueForSignOutToClear() =
        runTest {
            val rig = Rig(this)
            rig.queue.add(rig.queued(1), LocationTuning.QUEUE_CAP)
            rig.api.upload = { throw problem(401, "/problems/sign-in-required") }

            assertEquals(StopReason.SignedOut, started(rig).await())
            assertEquals(1, rig.queue.count())
        }

    @Test
    fun stopsOnceSignedOutButWaitsWhileTheSessionIsRead() =
        runTest {
            val rig = Rig(this)
            rig.sessionState.value = SessionState.Starting
            val run = started(rig)
            assertFalse(run.isCompleted)

            rig.sessionState.value = SessionState.SignedOut(signedInAs().server)
            runCurrent()

            assertEquals(StopReason.SignedOut, run.await())
        }

    @Test
    fun reportsThePhoneStateAndSendsOneThatFailedAfterTheNextUpload() =
        runTest {
            val rig = Rig(this)
            rig.api.phoneState = { if (it == SetLocationPhoneStateRequest.State.locationMinusOff) throw IOException("Offline") }
            val run = started(rig)
            assertEquals(listOf(SetLocationPhoneStateRequest.State.ok), rig.api.phoneStates)

            rig.phoneLocation.state.value = PhoneLocationState.LocationOff
            runCurrent()
            assertEquals(listOf(SetLocationPhoneStateRequest.State.ok), rig.api.phoneStates)

            rig.api.phoneState = {}
            deliver(rig)
            after(LocationTuning.movingSendInterval)
            assertEquals(
                listOf(SetLocationPhoneStateRequest.State.ok, SetLocationPhoneStateRequest.State.locationMinusOff),
                rig.api.phoneStates,
            )
            run.cancel()
        }

    @Test
    fun journalsTheRun() =
        runTest {
            val rig = Rig(this)
            rig.api.upload = { stored(sharing = UploadLocationPositions200Response.Sharing.off) }
            val run = started(rig)
            deliver(rig)
            after(LocationTuning.movingSendInterval)

            assertEquals(StopReason.SharingOff, run.await())
            val events = rig.journal.events
            assertTrue(events.first() is JournalEvent.ServiceStarted)
            assertEquals(
                LocationMode.Moving,
                rig.journal
                    .of<JournalEvent.ModeChanged>()
                    .first()
                    .mode,
            )
            assertEquals(
                64,
                rig.journal
                    .of<JournalEvent.FixesDelivered>()
                    .single()
                    .batteryPercent,
            )
            assertEquals(listOf("stored"), rig.journal.of<JournalEvent.Uploaded>().map { it.outcome })
            assertEquals(JournalEvent.ServiceStopped(rig.clock.now(), "SharingOff"), events.last())
        }

    private fun TestScope.startedToLocate(rig: Rig): Deferred<StopReason> =
        async { rig.session.run(locateOnly = true) }.also { runCurrent() }

    @Test
    fun aRunToLocateGoesLiveAndSharesOnOnceTheServerSaysTheMemberShares() =
        runTest {
            val rig = Rig(this)
            val run = startedToLocate(rig)
            assertEquals(LocationMode.Live, rig.session.mode.value)

            deliver(rig)
            assertEquals(listOf(listOf("id-1")), rig.uploaded)

            after(LocationTuning.liveFor + 1.minutes)
            assertFalse(run.isCompleted)
            assertTrue(rig.session.mode.value != LocationMode.Live)
            run.cancel()
        }

    @Test
    fun aRunToLocateTheServerNeverAnsweredStopsWithLiveModeAndDropsOnlyWhatItQueued() =
        runTest {
            val rig = Rig(this)
            rig.queue.add(rig.queued(1), LocationTuning.QUEUE_CAP)
            rig.verdict = { throw IOException("No route to host") }
            val run = startedToLocate(rig)
            deliver(rig)
            assertEquals(2, rig.queue.count())

            after(LocationTuning.liveFor)

            assertEquals(StopReason.LocateEnded, run.await())
            assertEquals(emptyList(), rig.api.uploads)
            assertEquals(listOf("q1"), rig.queue.positions.map { it.id })
        }

    @Test
    fun aRunToLocateSendsNothingForAMemberWhoDoesNotShare() =
        runTest {
            for (reason in listOf(StopReason.SharingPaused, StopReason.SharingOff)) {
                val rig = Rig(this)
                rig.verdict = { SharingVerdict.Stop(reason) }
                val run = startedToLocate(rig)

                deliver(rig)

                assertEquals(reason, run.await())
                assertEquals(emptyList(), rig.api.uploads, "$reason")
                assertEquals(0, rig.queue.count(), "$reason")
            }
        }
}
