package com.nothomealone.location.phone

import platform.Foundation.NSUserDefaults
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * Keeps when the member's pause ends, and [wakeUps] on until then: iOS wakes no app at a set time, so sharing starts
 * again at the first wake-up after the end (docs/mobile-app/decisions/0038).
 */
internal class IosPauseEndAlarm(
    private val wakeUps: SharingWakeUps,
    private val clock: Clock,
    private val kept: NSUserDefaults = NSUserDefaults.standardUserDefaults,
) : PauseEndAlarm {
    /** The end last set, also by an earlier run of the app; null with none. */
    val end: Instant?
        get() = if (kept.objectForKey(KEY) == null) null else Instant.fromEpochMilliseconds(kept.doubleForKey(KEY).toLong())

    override fun set(time: Instant) {
        kept.setDouble(time.toEpochMilliseconds().toDouble(), KEY)
        keepWaiting()
    }

    override fun cancel() {
        kept.removeObjectForKey(KEY)
        wakeUps.letGo(WakeUpReason.PauseEnd)
    }

    /** Goes on waiting for an end that an earlier run of the app set. */
    fun keepWaiting() {
        if (end != null) wakeUps.keepOn(WakeUpReason.PauseEnd)
    }

    /** Nothing to wait for once the end passed; one set meanwhile stays. */
    fun cancelIfPassed() {
        if (end?.let { it <= clock.now() } == true) cancel()
    }

    private companion object {
        const val KEY = "location.pauseEnd"
    }
}
