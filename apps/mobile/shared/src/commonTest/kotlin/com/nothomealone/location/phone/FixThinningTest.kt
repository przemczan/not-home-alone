package com.nothomealone.location.phone

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.time.Instant

class FixThinningTest {
    /** A fix [seconds] after the start, [metres] north of it. */
    private fun fix(
        seconds: Int,
        metres: Int = 0,
        accuracyM: Double = 10.0,
    ) = LocationFix(
        latitude = 52.0 + metres / METRES_IN_A_DEGREE,
        longitude = 21.0,
        accuracyM = accuracyM,
        recordedAt = Instant.fromEpochSeconds(1_800_000_000L + seconds),
    )

    @Test
    fun movingKeepsOneAMinuteThatIsFarEnough() {
        val thinning = FixThinning(LocationTuning.moving)
        val fixes = listOf(fix(0), fix(30, metres = 200), fix(60, metres = 20), fix(70, metres = 60), fix(100, metres = 300))
        assertEquals(listOf(fixes[0], fixes[3]), fixes.filter(thinning::keeps))
    }

    @Test
    fun aMuchSurerFixDoesNotWait() {
        val thinning = FixThinning(LocationTuning.moving)
        assertTrue(thinning.keeps(fix(0, accuracyM = 900.0)))
        assertFalse(thinning.keeps(fix(1, accuracyM = 600.0)))
        assertTrue(thinning.keeps(fix(2, accuracyM = 30.0)))
    }

    @Test
    fun aRestingPlaceIsLeftOnlyByANewerFixClearlyOutsideIt() {
        val place = RestingPlace(fix(0))
        assertTrue(place.isLeftBy(fix(600, metres = 500, accuracyM = 100.0)))
        assertFalse(place.isLeftBy(fix(600, metres = 500, accuracyM = 400.0)))
        assertFalse(place.isLeftBy(fix(-600, metres = 5_000)))
    }

    private companion object {
        const val METRES_IN_A_DEGREE = 111_195.0
    }
}
