package com.nothomealone.location.phone

/**
 * Keeps of a source's fixes those [request] asks for, where the platform can't: iOS delivers about one a second and
 * takes no interval (docs/mobile-app/decisions/0038). A fix is kept once the interval and the distance have both
 * passed since the last one kept. The first fixes after a start are often far off, so one that is much surer than the
 * last kept is kept early.
 */
class FixThinning(
    private val request: ModeRequest,
) {
    private var lastKept: LocationFix? = null

    /** Whether [fix], the next one the source delivered, is one to keep. */
    fun keeps(fix: LocationFix): Boolean {
        val last = lastKept
        val keeps = last == null || isDue(fix, last) || isMuchSurer(fix, last)
        if (keeps) lastKept = fix
        return keeps
    }

    private fun isDue(
        fix: LocationFix,
        last: LocationFix,
    ): Boolean = fix.recordedAt - last.recordedAt >= request.interval && distanceM(last, fix) >= request.minDistanceM

    private fun isMuchSurer(
        fix: LocationFix,
        last: LocationFix,
    ): Boolean = fix.accuracyM * LocationTuning.MUCH_SURER <= last.accuracyM
}
