package com.nothomealone.location.phone

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.emptyFlow
import kotlin.time.Instant

/** What the phone senses of the member moving (docs/location/android.md#modes). */
enum class MovementSignal {
    /** Significant motion, or (in `play`) a transition to walking, running, cycling or driving. */
    Started,

    /** In `play` only: a transition to still. */
    Stopped,
}

/**
 * Tells the location service when the member starts or stops moving: `TYPE_SIGNIFICANT_MOTION` in both
 * builds, activity transitions as well in `play` when the member granted "Physical activity".
 */
interface MovementDetector {
    /** Signals while collected; none on a phone without the sensors, which stays on time-based fixes. */
    fun signals(): Flow<MovementSignal>

    /** A phone with no way to sense movement. */
    object None : MovementDetector {
        override fun signals(): Flow<MovementSignal> = emptyFlow()
    }
}

/** The phone's battery level, read with each fix and sent with it (docs/location/decisions/0008). */
fun interface BatteryLevel {
    /** 0–100; null when the phone can't tell. */
    fun percent(): Int?
}

/** What the phone sees of its own location, as `PUT /api/v1/location/phone-state` takes it. */
enum class PhoneLocationState(
    val wire: String,
) {
    Ok("ok"),
    LocationOff("location-off"),
    PermissionRevoked("permission-revoked"),
}

/** Watches location being switched off or the permission revoked, and back (docs/location/android.md#the-location-service). */
interface PhoneLocationMonitor {
    /** The state now, and each change after. */
    val state: StateFlow<PhoneLocationState>
}

/** Starts and stops the platform's `location` foreground service, which runs while the member shares or their own reminders need it. */
interface LocationServiceControl {
    /** Whether the service runs now. */
    val running: StateFlow<Boolean>

    /** Starts the service; nothing when it runs already, or when Android doesn't let the app start it now. */
    fun start()

    /**
     * Starts the service for "locate now" alone: a run that goes live and stops once live mode ends, unless
     * the server said meanwhile that the member shares ([SharingSession.run]). Nothing when it runs already.
     */
    fun startToLocate(): ServiceStart

    /** Stops the service; nothing when it doesn't run. */
    fun stop()
}

/** What came of asking for the service to start. */
sealed interface ServiceStart {
    /** Asked: Android lets it start, though the service itself may still be refused its foreground start. */
    data object Started : ServiceStart

    data object AlreadyRunning : ServiceStart

    /** Android refused it, [why] as the exception or the missing permission says, for the log. */
    data class Refused(
        val why: String,
    ) : ServiceStart
}

/** Whether the member let the app take positions with no screen of its own open: background location. */
fun interface BackgroundLocationPermission {
    fun granted(): Boolean
}

/**
 * Wakes the app when the member's pause ends, with the app closed too, so the location service starts again
 * ([PauseEnd]). Inexact: a few minutes late is fine, and it needs no permission to set.
 */
interface PauseEndAlarm {
    /** Wakes the app at about [time], in place of the wake-up set before. */
    fun set(time: Instant)

    /** No wake-up; nothing when none is set. */
    fun cancel()

    /** A platform with no location service to start again. */
    object None : PauseEndAlarm {
        override fun set(time: Instant) = Unit

        override fun cancel() = Unit
    }
}
