package com.nothomealone.applock

import com.nothomealone.auth.SessionState
import com.nothomealone.platform.AppForeground
import com.nothomealone.platform.DeviceSettings
import com.nothomealone.platform.TimeSinceStart
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes

/**
 * The lock over the app's screens (docs/mobile-app/decisions/0043): when it locks, and what unlocks it. That the app
 * is unlocked is kept in memory only, so a new process always asks. It covers the screens and encrypts nothing.
 * Main thread only.
 */
class AppLock(
    private val deviceSettings: DeviceSettings,
    private val prompt: UnlockPrompt,
    private val trips: AppTrips,
    private val foreground: AppForeground,
    private val session: Flow<SessionState>,
    private val timeSinceStart: TimeSinceStart,
    /** The app's own, on the main thread: the lock and an open prompt outlive the screen that shows them. */
    private val scope: CoroutineScope,
    /** Drops the tap or share that waited behind the lock, so the next member doesn't get it. */
    private val dropWaiting: () -> Unit,
) {
    private val current = MutableStateFlow(AppLockState())
    val state: StateFlow<AppLockState> = current.asStateFlow()

    /** Whether this phone's app has an app lock to offer. */
    val isOffered: Boolean get() = prompt.isSupported

    /** Opens the phone's settings, to set a screen lock; null where no app may. */
    val openScreenLockSettings: (() -> Unit)? get() = prompt.openScreenLockSettings

    /** Whether the prompt's title may name the app. */
    val promptMayNameApp: Boolean get() = prompt.mayNameApp

    private var running: Job? = null
    private var asking = false
    private var leftAt = Duration.ZERO
    private var leftOnTrip = false

    /** Starts the lock, for as long as the process lives; again, as when Android makes the activity anew, changes nothing. */
    fun start() {
        if (running == null) running = scope.launch { run() }
    }

    /** Opens the prompt to unlock the app under [title]. */
    fun askToUnlock(title: String) {
        scope.launch { unlock(title) }
    }

    /** Reads the setting, then follows the app leaving and coming back, and the session ending; for the app's life. */
    suspend fun run(): Unit =
        coroutineScope {
            if (current.value.phase == AppLockPhase.Reading) read()
            launch { foreground.inForeground.collect { inForeground -> if (inForeground) cameBack() else left() } }
            launch { session.collect { if (it !is SessionState.SignedIn && it != SessionState.Starting) sessionEnded() } }
        }

    /** The app opened anew while its process still ran, as after two Backs or a swipe out of the recent apps. */
    fun openedFromClosed() {
        if (current.value.phase != AppLockPhase.Reading && current.value.isOn) lock()
    }

    /**
     * The app went out of use while still on the screen, or came back into it. The recent apps show it live then, so it is
     * covered, which isn't leaving. Something the app itself opened, such as the prompt, may lie over it.
     */
    fun setInUse(inUse: Boolean) = current.update { it.copy(inUse = inUse || trips.underway) }

    /** Asks to unlock the app under [title]. */
    suspend fun unlock(title: String) {
        if (current.value.phase != AppLockPhase.Locked) return
        current.update { it.copy(promptDue = false, lastTryFailed = false) }
        when (ask(title)) {
            UnlockResult.Unlocked -> open()
            UnlockResult.Failed -> current.update { it.copy(lastTryFailed = true) }
            UnlockResult.Cancelled, UnlockResult.NoScreenLock, null -> Unit
        }
    }

    /** Asks to unlock under [title], then switches the app lock [on] or off; null when the prompt was already open. */
    suspend fun switch(
        on: Boolean,
        title: String,
    ): UnlockResult? {
        val result = ask(title)
        if (result == UnlockResult.Unlocked) {
            keep(LockAgain.Default.takeIf { on })
            open()
        }
        return result
    }

    /** Changes when it locks again, which doesn't ask. */
    suspend fun lockAgain(lockAgain: LockAgain) {
        if (current.value.isOn) keep(lockAgain)
    }

    /** Looks again whether the phone has a screen lock, as the member may have just set one. */
    fun lookForScreenLock() = current.update { it.copy(hasScreenLock = prompt.hasScreenLock()) }

    private suspend fun read() {
        val kept = LockAgain.ofKept(deviceSettings.appLockAgain()).takeIf { isOffered }
        current.update { it.copy(lockAgain = kept, phase = AppLockPhase.Open) }
        if (kept != null) lock()
    }

    private suspend fun keep(lockAgain: LockAgain?) {
        deviceSettings.setAppLockAgain(lockAgain?.name)
        current.update { it.copy(lockAgain = lockAgain) }
    }

    /** Null when the prompt is already open. */
    private suspend fun ask(title: String): UnlockResult? {
        if (asking) return null
        lookForScreenLock()
        if (!current.value.hasScreenLock) return UnlockResult.NoScreenLock
        asking = true
        return try {
            // Older Androids ask for the screen lock on a screen of its own, which isn't leaving the app.
            trips.during { prompt.ask(title) }
        } finally {
            asking = false
        }
    }

    private fun left() {
        if (current.value.phase != AppLockPhase.Open || !current.value.isOn) return
        leftAt = timeSinceStart.now()
        leftOnTrip = trips.underway
        current.update { it.copy(phase = AppLockPhase.Away) }
    }

    private fun cameBack() {
        val state = current.value
        when (state.phase) {
            AppLockPhase.Away -> {
                val chosen = state.lockAgain?.after ?: Duration.ZERO
                val allowed = if (leftOnTrip) maxOf(chosen, TRIP_MAY_TAKE) else chosen
                if (timeSinceStart.now() - leftAt >= allowed) lock() else open()
            }

            // The prompt's own screen, where it has one, comes back here too: it must not ask again by itself.
            AppLockPhase.Locked -> {
                if (!asking) current.update { it.copy(promptDue = true) }
            }

            AppLockPhase.Open, AppLockPhase.Reading -> {
                Unit
            }
        }
        trips.end()
    }

    private fun lock() = current.update { it.copy(phase = AppLockPhase.Locked, promptDue = !asking, lastTryFailed = false) }

    private fun open() = current.update { it.copy(phase = AppLockPhase.Open, promptDue = false, lastTryFailed = false) }

    /**
     * Signing out switches the lock off, whichever way the session ended. It follows the session rather than being a
     * SignOutCleaner: those run while the member's screens are still there, which would show without the lock.
     */
    private suspend fun sessionEnded() {
        if (current.value.phase == AppLockPhase.Locked) dropWaiting()
        open()
        if (current.value.isOn) keep(null)
    }

    private companion object {
        val TRIP_MAY_TAKE = 1.minutes
    }
}
