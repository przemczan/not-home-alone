package com.nothomealone.location.phone

import kotlinx.coroutines.flow.Flow
import kotlin.time.Duration
import kotlin.time.Instant

/** One position the phone took: where, how sure in metres, and when (docs/location/android.md#the-location-source). */
data class LocationFix(
    val latitude: Double,
    val longitude: Double,
    val accuracyM: Double,
    val recordedAt: Instant,
    /** Whether the phone rests here and is silent until it leaves; only a source that is woken then says so. */
    val silentAtRest: Boolean = false,
)

/** How hard the source tries: [Balanced] mostly by Wi-Fi and cell towers, [High] by satellites as well. */
enum class LocationAccuracy { Balanced, High }

/** What a mode asks the source for; [LocationTuning] holds each mode's. */
data class ModeRequest(
    val accuracy: LocationAccuracy,
    val interval: Duration,
    /** How far apart two fixes must be; zero for any distance. */
    val minDistanceM: Double,
    /** How late the source may deliver a fix, batched with others; zero for at once. */
    val maxDelay: Duration,
)

/**
 * Where positions come from: the fused provider in `play`, the platform's `LocationManager` in `fdroid`
 * (docs/location/decisions/0003-android-collection.md), bound per flavor through Koin. Each fix comes with
 * its latitude, longitude, accuracy and time.
 */
interface LocationSource {
    /**
     * Whether the source delivers fixes late in batches ([ModeRequest.maxDelay]). The `fdroid` source below
     * API 31 doesn't, so still mode asks it for one fresh fix at each interval instead.
     */
    val batches: Boolean

    /**
     * The fixes [request] asks for, as the source delivers them: a batch at a time, oldest first, one fix
     * each without batching. Collecting starts the updates and cancelling stops them.
     */
    fun updates(request: ModeRequest): Flow<List<LocationFix>>

    /** One fresh fix at [accuracy]; null when none came within [timeout]. */
    suspend fun freshFix(
        accuracy: LocationAccuracy,
        timeout: Duration,
    ): LocationFix?
}
