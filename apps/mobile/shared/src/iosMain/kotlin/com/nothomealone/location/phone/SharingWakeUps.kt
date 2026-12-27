package com.nothomealone.location.phone

import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.ObjCSignatureOverride
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import platform.CoreLocation.CLCircularRegion
import platform.CoreLocation.CLLocationCoordinate2DMake
import platform.CoreLocation.CLLocationManager
import platform.CoreLocation.CLLocationManagerDelegateProtocol
import platform.CoreLocation.CLRegion
import platform.Foundation.NSError
import platform.Foundation.NSUserDefaults
import platform.darwin.NSObject
import platform.darwin.dispatch_async
import platform.darwin.dispatch_get_main_queue
import kotlin.time.Clock
import kotlin.time.Duration.Companion.seconds

/** What needs iOS to wake the app. */
internal enum class WakeUpReason {
    /** The app started with wake-ups on, perhaps by one, and what to do about it isn't settled yet. */
    Launch,

    /** The location service runs. */
    Service,

    /** The member paused, and sharing starts again at the first wake-up after the end. */
    PauseEnd,
}

/**
 * What wakes the app, or starts it again after iOS ended it, while something needs it to (docs/mobile-app/decisions/0038):
 * significant location changes, and a region around where the phone rests. iOS keeps both for the app
 * across a restart of the phone. They need the member to have chosen Always.
 */
internal class SharingWakeUps(
    private val backgroundTime: BackgroundTime,
    private val clock: Clock,
    private val kept: NSUserDefaults = NSUserDefaults.standardUserDefaults,
) {
    /** Whether something needed them as the app last ended, so that iOS may have started it for one. */
    val wereOn: Boolean = kept.boolForKey(ON)

    private val wokenEvents = MutableSharedFlow<Unit>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    private val leftEvents = MutableSharedFlow<Unit>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    private val permissionEvents = MutableSharedFlow<Unit>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)

    /** iOS woke the app, or told it while it ran. */
    val woken: SharedFlow<Unit> = wokenEvents.asSharedFlow()

    /** The phone left the place where it rested. */
    val left: SharedFlow<Unit> = leftEvents.asSharedFlow()

    /** The member may have changed what the app may do with location. */
    val permissionChanged: SharedFlow<Unit> = permissionEvents.asSharedFlow()

    // The rest is the main thread's, whose run loop Core Location answers on.
    private val reasons = mutableSetOf<WakeUpReason>()
    private var resting = false
    private var place: RestingPlace? = null
    private var region: CLRegion? = null

    /** Whether iOS watches [region]; null until it says. */
    private val regionWatched = MutableStateFlow<Boolean?>(null)
    private val events =
        WakeUpEvents(
            onPermissionChange = ::onPermissionChange,
            onLocations = ::onSignificantChange,
            onExit = ::onExit,
            onRegionWatched = { regionWatched.value = it },
        )

    fun keepOn(reason: WakeUpReason) =
        onMain {
            if (reasons.add(reason)) apply()
        }

    fun letGo(reason: WakeUpReason) =
        onMain {
            if (reasons.remove(reason)) apply()
        }

    /** The phone came to rest, where isn't known yet: any significant change counts as leaving. */
    fun startResting() =
        onMain {
            resting = true
            place = null
        }

    /** The phone rests at [fix]; answers whether iOS wakes the app once it leaves. */
    suspend fun restAround(fix: LocationFix): Boolean =
        withContext(Dispatchers.Main) {
            if (!resting) return@withContext false
            place = RestingPlace(fix)
            region = regionAround(fix)
            regionWatched.value = null
            apply()
            // Without the rest iOS may never answer.
            conditions(watched = true).met && conditions(watched = isWatching()).met
        }

    /** Whether the member lets iOS wake the app. */
    suspend fun areAllowed(): Boolean = withContext(Dispatchers.Main) { conditions(watched = true).met }

    fun stopResting() =
        onMain {
            resting = false
            place = null
            region = null
            apply()
        }

    private fun conditions(watched: Boolean) =
        WakeUpConditions(
            always = events.manager.allowsAlways,
            precise = events.manager.allowsPrecise,
            backgroundRefresh = allowsBackgroundRefresh(),
            watched = watched,
        )

    private suspend fun isWatching(): Boolean =
        reasons.isNotEmpty() &&
            CLLocationManager.significantLocationChangeMonitoringAvailable() &&
            withTimeoutOrNull(REGION_ANSWER_WAIT) { regionWatched.filterNotNull().first() } == true

    private fun onPermissionChange() {
        apply()
        permissionEvents.tryEmit(Unit)
    }

    /** Has iOS watch for what is needed now, and for nothing else; again whenever the member changes what the app may do. */
    private fun apply() {
        kept.setBool(reasons.isNotEmpty(), ON)
        if (reasons.isEmpty()) {
            events.manager.stopMonitoringSignificantLocationChanges()
        } else {
            events.manager.startMonitoringSignificantLocationChanges()
        }
        val wanted = region.takeIf { reasons.isNotEmpty() }
        // One of the same name is replaced; one left from before the app was last ended goes.
        if (wanted != null) {
            events.manager.startMonitoringForRegion(wanted)
        } else {
            events.manager.monitoredRegions
                .filterIsInstance<CLRegion>()
                .forEach(events.manager::stopMonitoringForRegion)
        }
    }

    private fun onSignificantChange(locations: List<*>) {
        val fix = fixesOf(locations, clock.now()).lastOrNull()
        val at = place
        wake(left = fix != null && (at == null || at.isLeftBy(fix)))
    }

    private fun onExit() = wake(left = true)

    private fun wake(left: Boolean) {
        // One iOS had on its way as the last reason went.
        if (reasons.isEmpty()) return
        backgroundTime.ask()
        if (left && resting) leftEvents.tryEmit(Unit)
        wokenEvents.tryEmit(Unit)
    }

    private fun onMain(work: () -> Unit) = dispatch_async(dispatch_get_main_queue()) { work() }

    @OptIn(ExperimentalForeignApi::class)
    private fun regionAround(fix: LocationFix): CLRegion =
        CLCircularRegion(
            center = CLLocationCoordinate2DMake(fix.latitude, fix.longitude),
            radius = LocationTuning.RESTING_RADIUS_M,
            identifier = "resting-place",
        ).apply {
            notifyOnEntry = false
            notifyOnExit = true
        }

    private companion object {
        const val ON = "location.wakeUpsOn"

        val REGION_ANSWER_WAIT = 3.seconds
    }
}

/** The phone starts to move as it leaves where it rested; standard updates themselves say when it stops ([ModeSwitcher]). */
internal class LeavingRestDetector(
    private val wakeUps: SharingWakeUps,
) : MovementDetector {
    override fun signals(): Flow<MovementSignal> = wakeUps.left.map { MovementSignal.Started }
}

/** The one location manager that wakes the app, with what it tells. Main thread only. */
private class WakeUpEvents(
    private val onPermissionChange: () -> Unit,
    private val onLocations: (List<*>) -> Unit,
    private val onExit: () -> Unit,
    private val onRegionWatched: (Boolean) -> Unit,
) : NSObject(),
    CLLocationManagerDelegateProtocol {
    /** Made at first use, which is on the main thread. */
    val manager: CLLocationManager by lazy { CLLocationManager().also { it.delegate = this } }

    override fun locationManagerDidChangeAuthorization(manager: CLLocationManager) = onPermissionChange()

    override fun locationManager(
        manager: CLLocationManager,
        didUpdateLocations: List<*>,
    ) = onLocations(didUpdateLocations)

    @ObjCSignatureOverride
    override fun locationManager(
        manager: CLLocationManager,
        didExitRegion: CLRegion,
    ) = onExit()

    @ObjCSignatureOverride
    override fun locationManager(
        manager: CLLocationManager,
        didStartMonitoringForRegion: CLRegion,
    ) = onRegionWatched(true)

    override fun locationManager(
        manager: CLLocationManager,
        monitoringDidFailForRegion: CLRegion?,
        withError: NSError,
    ) = onRegionWatched(false)

    // Core Location goes on by itself, or the member's next change of permission starts it again.
    override fun locationManager(
        manager: CLLocationManager,
        didFailWithError: NSError,
    ) = Unit
}
