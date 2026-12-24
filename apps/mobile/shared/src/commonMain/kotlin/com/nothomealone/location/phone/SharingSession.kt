package com.nothomealone.location.phone

import com.nothomealone.auth.SessionState
import com.nothomealone.live.ReconnectBackoff
import com.nothomealone.platform.NetworkMonitor
import com.nothomealone.platform.isOnline
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.concurrent.Volatile
import kotlin.random.Random
import kotlin.time.Clock
import kotlin.time.Duration
import kotlin.uuid.Uuid

/** Why a [SharingSession] ended, so the location service stops. */
enum class StopReason {
    /** The member paused, on this phone or another. */
    SharingPaused,

    /** The member stopped sharing, or nobody sees them now. */
    SharingOff,

    /** The member no longer has edit on location (403). */
    NoEdit,

    /** An admin switched location off (404 `module-switched-off`). */
    ModuleSwitchedOff,

    /** The session ended, here or by a 401; sign-out cleared the queue with the rest of the database. */
    SignedOut,

    /** The session is a shared device's, which never shares (accounts 0007). */
    SharedDevice,

    /** A run for "locate now" alone ended with live mode, the server never having said the member shares. */
    LocateEnded,
}

/**
 * What the `location` foreground service does while it runs (docs/location/android.md, The location
 * service and The offline queue; decision 0004): it takes fixes in the mode [ModeSwitcher] says, queues each
 * with an id made here, and sends the queue in batches, oldest first. The Android service gets one from Koin
 * for each run and calls [run], which returns why the service should stop.
 *
 * - **Before it sends anything,** the [SharingCheck] must say it may share: a run started after a boot, an
 *   update or a kill wasn't checked in the app, and a shared device or a member who doesn't share ends it
 *   with the queue cleared. A check that fails is retried as an upload is.
 * - **Fixes:** the source's updates for the mode, asked again at each change of mode. A source without
 *   batching gets one fresh fix every still interval in still mode instead.
 * - **When it sends:** at each fix in live mode, every [LocationTuning.movingSendInterval] in moving mode,
 *   at each delivery in still mode, at once when moving or live mode begins, and when the connection comes
 *   back. Offline it doesn't try.
 * - **Answers:** see [UploadAnswer]. A retry backs off from [LocationTuning.retryFirst] up to
 *   [LocationTuning.retryMax]; the connection coming back sends at once. An answer saying `watched` keeps
 *   the phone live; one saying sharing is paused or off ends the run with the queue cleared, as do 403 and a
 *   switched-off module. A pause's end isn't in the answer: the [SharingCheck] asked once more finds it, and
 *   [PauseEnd] wakes the phone then.
 * - **Phone state:** sent through [PhoneStateReporter] as the [PhoneLocationMonitor] sees it change.
 * - **For "locate now" alone** (`run(locateOnly = true)`, the service started by the push while it didn't
 *   run): live from the start; once live mode ends it stops, the positions it queued removed unsent, unless
 *   the [SharingCheck] said by then that the member shares, which makes it an ordinary run, as the app would
 *   have started anyway (docs/location/decisions/0007-live-position-and-locate-now.md). Like any run it sends
 *   nothing before the check, and stops with the queue cleared when the check or an answer says sharing is
 *   paused or off, so a member who doesn't share is never located.
 *
 * Everything it does goes to the [LocationJournal], which the measuring build reads (docs/location/measuring.md).
 */
class SharingSession(
    private val source: LocationSource,
    private val movement: MovementDetector,
    private val battery: BatteryLevel,
    private val phoneLocation: PhoneLocationMonitor,
    private val queue: LocationQueueDao,
    private val uploader: PositionUploader,
    private val sharingCheck: SharingCheck,
    private val phoneState: PhoneStateReporter,
    private val liveRequests: LiveRequests,
    private val networkMonitor: NetworkMonitor,
    private val session: StateFlow<SessionState>,
    private val journal: LocationJournal,
    private val clock: Clock,
    private val newId: () -> String = { Uuid.random().toString() },
    random: Random = Random.Default,
) {
    private val switcher = ModeSwitcher(clock)
    private val backoff = ReconnectBackoff(random, firstStep = LocationTuning.retryFirst, maxStep = LocationTuning.retryMax)
    private val wakes = Channel<Unit>(Channel.CONFLATED)
    private val reconnects = Channel<Unit>(Channel.CONFLATED)

    @Volatile
    private var mayShare = false

    /** The ids a locate-only run queued, removed unsent if it ends without the server saying the member shares. */
    private val queuedToLocate = mutableSetOf<String>()
    private val queuedToLocateLock = Mutex()
    private var locateOnly = false

    /** The mode it takes fixes in now. */
    val mode: StateFlow<LocationMode> = switcher.mode

    /** Shares until something says to stop, and answers what; [locateOnly] for a run "locate now" started. */
    suspend fun run(locateOnly: Boolean = false): StopReason {
        this.locateOnly = locateOnly
        journal.record(JournalEvent.ServiceStarted(clock.now()))
        if (locateOnly) switcher.goLive()
        val reason =
            try {
                coroutineScope {
                    val stop = CompletableDeferred<StopReason>()
                    launch { followMode() }
                    launch { takeFixes() }
                    launch { sendEveryMovingInterval() }
                    launch { movement.signals().collect { switcher.onSignal(it) } }
                    launch { liveRequests.askedAt.filterNotNull().collect { switcher.goLive(it) } }
                    launch { endModesOnTime() }
                    launch { phoneLocation.state.collect { phoneState.report(it) } }
                    launch { onReconnect() }
                    launch { stop.complete(signedOut()) }
                    launch { stop.complete(sendLoop()) }
                    if (locateOnly) launch { stop.complete(endOfLocate()) }
                    stop.await().also { coroutineContext.cancelChildren() }
                }
            } catch (cancelled: CancellationException) {
                journal.record(JournalEvent.ServiceStopped(clock.now(), CANCELLED))
                throw cancelled
            }
        journal.record(JournalEvent.ServiceStopped(clock.now(), reason.name))
        return reason
    }

    /** Logs each mode, and sends at once when moving or live mode begins. */
    private suspend fun followMode() {
        mode.collect { mode ->
            journal.record(JournalEvent.ModeChanged(clock.now(), mode))
            if (mode != LocationMode.Still) wakes.trySend(Unit)
        }
    }

    private suspend fun takeFixes() {
        mode.collectLatest { mode ->
            if (mode == LocationMode.Still && !source.batches) {
                while (true) {
                    delay(LocationTuning.still.interval)
                    source.freshFix(LocationTuning.still.accuracy, LocationTuning.freshFixTimeout)?.let { deliver(listOf(it)) }
                }
            } else {
                source.updates(LocationTuning.requestFor(mode)).collect { deliver(it) }
            }
        }
    }

    /** Queues [fixes], each with its own id and the battery level read now, then lets the switcher see them. */
    private suspend fun deliver(fixes: List<LocationFix>) {
        if (fixes.isEmpty()) return
        val mode = mode.value
        val moving = switcher.moving
        val batteryPercent = battery.percent()
        journal.record(JournalEvent.FixesDelivered(clock.now(), mode, fixes, batteryPercent))
        val positions =
            fixes.map { fix ->
                QueuedPositionEntity(
                    id = newId(),
                    latitude = fix.latitude,
                    longitude = fix.longitude,
                    accuracyM = fix.accuracyM,
                    recordedAt = fix.recordedAt.toEpochMilliseconds(),
                    mode = mode.wire,
                    moving = moving,
                    batteryPercent = batteryPercent,
                )
            }
        if (locateOnly && !mayShare) queuedToLocateLock.withLock { queuedToLocate += positions.map { it.id } }
        val dropped = queue.add(positions, LocationTuning.QUEUE_CAP)
        if (dropped > 0) journal.record(JournalEvent.Dropped(clock.now(), dropped, QUEUE_FULL))
        if (mode != LocationMode.Moving) wakes.trySend(Unit)
        // Last: a change of mode it makes cancels the collection that delivered these.
        switcher.onFixes(fixes)
    }

    private suspend fun sendEveryMovingInterval() {
        mode.collectLatest { mode ->
            if (mode != LocationMode.Moving) return@collectLatest
            while (true) {
                delay(LocationTuning.movingSendInterval)
                wakes.trySend(Unit)
            }
        }
    }

    /** Ends live mode, or moving mode, when the switcher says their time comes. */
    private suspend fun endModesOnTime() {
        switcher.nextCheck.collectLatest { at ->
            if (at == null) return@collectLatest
            // Again until the clock says so: a delay may end a moment before the wall clock gets there.
            while (true) {
                val wait = at - clock.now()
                if (wait <= Duration.ZERO) break
                delay(wait)
            }
            switcher.check()
            awaitCancellation()
        }
    }

    /** Back online, it sends at once, the phone state that failed to go as well. */
    private suspend fun onReconnect() {
        networkMonitor.network
            .map { it != null }
            .distinctUntilChanged()
            .drop(1)
            .filter { it }
            .collect {
                reconnects.trySend(Unit)
                wakes.trySend(Unit)
                phoneState.flush()
            }
    }

    /**
     * A locate-only run's end: once live mode ends, unless the server said meanwhile that the member shares,
     * which keeps it running as an ordinary run.
     */
    private suspend fun endOfLocate(): StopReason {
        mode.first { it == LocationMode.Live }
        mode.first { it != LocationMode.Live }
        if (mayShare) awaitCancellation()
        queue.remove(queuedToLocateLock.withLock { queuedToLocate.toList() })
        return StopReason.LocateEnded
    }

    /** Once the session ends; while it is still being read, as after a reboot, it waits. */
    private suspend fun signedOut(): StopReason {
        session.first { it !is SessionState.SignedIn && it != SessionState.Starting }
        return StopReason.SignedOut
    }

    /** Sends at each wake, backing off while the server can't be reached; answers why to stop. */
    private suspend fun sendLoop(): StopReason {
        while (true) {
            wakes.receive()
            var pass = sendAll()
            while (pass == Pass.Retry && networkMonitor.isOnline) {
                reconnects.tryReceive()
                withTimeoutOrNull(backoff.next()) { reconnects.receive() }
                pass = sendAll()
            }
            if (pass is Pass.Stop) return pass.reason
        }
    }

    /** Sends the queue in batches until it is empty or an answer says otherwise. */
    private suspend fun sendAll(): Pass {
        if (!networkMonitor.isOnline) return Pass.Offline
        if (!mayShare) checkMayShare()?.let { return it }
        while (true) {
            val batch = queue.oldest(LocationTuning.BATCH_SIZE)
            if (batch.isEmpty()) return Pass.Done
            val answer = uploader.upload(batch)
            journal.record(JournalEvent.Uploaded(clock.now(), mode.value, batch.size, answer.outcome()))
            when (answer) {
                is UploadAnswer.Stored -> {
                    backoff.reset()
                    queue.remove(batch.map { it.id })
                    if (answer.refused.isNotEmpty()) journal.record(JournalEvent.Refused(clock.now(), answer.refused))
                    if (answer.watched) switcher.goLive()
                    phoneState.flush()
                    when (answer.sharing) {
                        OwnSharing.On -> {}

                        OwnSharing.Paused -> {
                            findPauseEnd()
                            return stopWithQueueCleared(StopReason.SharingPaused)
                        }

                        OwnSharing.Off -> {
                            return stopWithQueueCleared(StopReason.SharingOff)
                        }
                    }
                }

                UploadAnswer.Malformed -> {
                    queue.remove(batch.map { it.id })
                    journal.record(JournalEvent.Dropped(clock.now(), batch.size, MALFORMED))
                }

                UploadAnswer.SignedOut -> {
                    return Pass.Stop(StopReason.SignedOut)
                }

                UploadAnswer.NoEdit -> {
                    return stopWithQueueCleared(StopReason.NoEdit)
                }

                UploadAnswer.ModuleSwitchedOff -> {
                    return stopWithQueueCleared(StopReason.ModuleSwitchedOff)
                }

                UploadAnswer.Retry -> {
                    return Pass.Retry
                }
            }
        }
    }

    /** Asks the [SharingCheck] once a run; null once it may share, else how the pass ends. */
    private suspend fun checkMayShare(): Pass? {
        val whyNot =
            try {
                sharingCheck.whyNot()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                return Pass.Retry
            }
        if (whyNot != null) return stopWithQueueCleared(whyNot)
        mayShare = true
        return null
    }

    /** An answer said paused, without until when: the check, asked again, reads the pause's end for [PauseEnd]. */
    private suspend fun findPauseEnd() {
        try {
            sharingCheck.whyNot()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // The app finds it at its next check, as when it next opens.
        }
    }

    private suspend fun stopWithQueueCleared(reason: StopReason): Pass {
        queue.clear()
        return Pass.Stop(reason)
    }

    /** How a pass over the queue ended. */
    private sealed interface Pass {
        data object Done : Pass

        data object Offline : Pass

        data object Retry : Pass

        data class Stop(
            val reason: StopReason,
        ) : Pass
    }

    private companion object {
        const val CANCELLED = "cancelled"
        const val QUEUE_FULL = "queue full"
        const val MALFORMED = "dropped 422"
    }
}

/** The answer as the journal names it. */
private fun UploadAnswer.outcome(): String =
    when (this) {
        is UploadAnswer.Stored -> JournalEvent.Uploaded.STORED
        UploadAnswer.Malformed -> "dropped 422"
        UploadAnswer.SignedOut -> "signed out"
        UploadAnswer.NoEdit -> "no edit"
        UploadAnswer.ModuleSwitchedOff -> "module switched off"
        UploadAnswer.Retry -> "retry"
    }
