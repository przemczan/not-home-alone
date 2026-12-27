package com.nothomealone.location.phone

import com.nothomealone.platform.AppForeground
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.mapNotNull
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.withTimeoutOrNull
import platform.CoreLocation.CLLocationManager
import platform.CoreLocation.CLLocationManagerDelegateProtocol
import platform.CoreLocation.kCLLocationAccuracyHundredMeters
import platform.CoreLocation.kCLLocationAccuracyNearestTenMeters
import platform.Foundation.NSError
import platform.darwin.NSObject
import kotlin.time.Clock
import kotlin.time.Duration
import kotlin.time.Instant

/**
 * Positions from Core Location (docs/mobile-app/decisions/0038): standard updates while the phone moves, and nothing
 * running while it rests, when [wakeUps] wake the app for one position at a time.
 */
internal class IosLocationSource(
    private val wakeUps: SharingWakeUps,
    private val backgroundTime: BackgroundTime,
    private val foreground: AppForeground,
    private val clock: Clock,
) : LocationSource {
    // The session's own timer for still mode wouldn't run while iOS suspends the app.
    override val batches = true

    /** A request that lets its fixes come late is a resting phone's. */
    override fun updates(request: ModeRequest): Flow<List<LocationFix>> =
        if (request.maxDelay > Duration.ZERO) resting(request) else following(request)

    private fun following(request: ModeRequest): Flow<List<LocationFix>> =
        flow {
            val thinning = FixThinning(request)
            emitAll(standardUpdates(request.accuracy).map { fixes -> fixes.filter(thinning::keeps) }.filter { it.isNotEmpty() })
        }

    /**
     * One fix as the phone comes to rest, then one each time the app wakes or opens and the last is older than the
     * interval, or no longer says rightly whether the app is woken once the phone leaves ([LocationFix.silentAtRest]).
     */
    private fun resting(request: ModeRequest): Flow<List<LocationFix>> =
        flow {
            wakeUps.startResting()
            try {
                var last: RestingFix? = null
                val occasions =
                    merge(
                        wakeUps.woken,
                        wakeUps.permissionChanged,
                        foreground.inForeground
                            .drop(1)
                            .filter { it }
                            .map { },
                    )
                emitAll(
                    occasions.onStart { emit(Unit) }.conflate().mapNotNull {
                        val wakesAllowed = wakeUps.areAllowed()
                        val lastStands =
                            last?.let { it.wakesAllowed == wakesAllowed && clock.now() - it.recordedAt < request.interval } == true
                        if (lastStands) return@mapNotNull null
                        backgroundTime.ask()
                        val fix = freshFix(request.accuracy, LocationTuning.freshFixTimeout) ?: return@mapNotNull null
                        // Again, for the time it takes to send.
                        backgroundTime.ask()
                        last = RestingFix(fix.recordedAt, wakesAllowed)
                        listOf(fix.copy(silentAtRest = wakeUps.restAround(fix)))
                    },
                )
            } finally {
                wakeUps.stopResting()
            }
        }

    override suspend fun freshFix(
        accuracy: LocationAccuracy,
        timeout: Duration,
    ): LocationFix? = withTimeoutOrNull(timeout) { oneFix(accuracy).firstOrNull() }

    /** Core Location's updates until cancelled, on the main thread, whose run loop it answers on. */
    private fun standardUpdates(accuracy: LocationAccuracy): Flow<List<LocationFix>> =
        callbackFlow {
            val updates = StandardUpdates(accuracy) { trySend(fixesOf(it, clock.now())) }
            updates.follow()
            awaitClose { updates.stop() }
        }.flowOn(Dispatchers.Main)

    /** One fix; none when Core Location found no position. */
    private fun oneFix(accuracy: LocationAccuracy): Flow<LocationFix> =
        callbackFlow {
            val updates =
                StandardUpdates(accuracy, onFailure = { close() }) { locations ->
                    fixesOf(locations, clock.now()).lastOrNull()?.let { trySend(it) }
                    close()
                }
            updates.requestOne()
            awaitClose { updates.stop() }
        }.flowOn(Dispatchers.Main)
}

/** The last fix of a resting phone: when, and whether the member let iOS wake the app then. */
private data class RestingFix(
    val recordedAt: Instant,
    val wakesAllowed: Boolean,
)

/** A location manager of its own, so each use starts and stops without touching another's. Main thread only. */
private class StandardUpdates(
    accuracy: LocationAccuracy,
    private val onFailure: () -> Unit = {},
    private val onLocations: (List<*>) -> Unit,
) : NSObject(),
    CLLocationManagerDelegateProtocol {
    private val manager = CLLocationManager()
    private var following = false

    init {
        manager.desiredAccuracy =
            when (accuracy) {
                LocationAccuracy.High -> kCLLocationAccuracyNearestTenMeters
                LocationAccuracy.Balanced -> kCLLocationAccuracyHundredMeters
            }
        // Nothing would start them again once iOS paused them.
        manager.pausesLocationUpdatesAutomatically = false
        manager.delegate = this
    }

    fun follow() {
        following = true
        allowBackground()
        manager.startUpdatingLocation()
    }

    fun requestOne() {
        allowBackground()
        manager.requestLocation()
    }

    fun stop() {
        following = false
        manager.stopUpdatingLocation()
        manager.delegate = null
    }

    /** Only with Always: with While Using the phone shares while the app is open. */
    private fun allowBackground() {
        manager.allowsBackgroundLocationUpdates = manager.allowsAlways
    }

    // Updates refused for want of permission don't start by themselves once it is granted.
    override fun locationManagerDidChangeAuthorization(manager: CLLocationManager) {
        if (following) follow()
    }

    override fun locationManager(
        manager: CLLocationManager,
        didUpdateLocations: List<*>,
    ) = onLocations(didUpdateLocations)

    // Core Location goes on trying by itself after a failure of standard updates; one position asked for has none.
    override fun locationManager(
        manager: CLLocationManager,
        didFailWithError: NSError,
    ) = onFailure()
}
