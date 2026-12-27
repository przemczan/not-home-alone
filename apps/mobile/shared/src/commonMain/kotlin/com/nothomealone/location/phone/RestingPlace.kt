package com.nothomealone.location.phone

/** Where a phone in still mode rests, on a platform that wakes the app by its position alone (docs/mobile-app/decisions/0038). */
class RestingPlace(
    private val at: LocationFix,
) {
    /** Whether [fix] is clearly away from here: one taken before the phone came to rest, or one that may be here, isn't. */
    fun isLeftBy(fix: LocationFix): Boolean =
        fix.recordedAt > at.recordedAt && distanceM(at, fix) > LocationTuning.RESTING_RADIUS_M + fix.accuracyM
}
