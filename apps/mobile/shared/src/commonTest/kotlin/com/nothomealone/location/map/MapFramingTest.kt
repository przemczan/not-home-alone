package com.nothomealone.location.map

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.runTest
import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** What moves the camera, and which spot the pin in the middle of the free part stands on. */
class MapFramingTest {
    @Test
    fun theCameraMovesOnceForEachThingAskedFor() {
        val framing = Framing()
        val today = MapFocus.Everything("today").intent
        assertTrue(framing.isDue(today))
        assertFalse(framing.framed)

        framing.show(today)

        // Also once the markers vanished and came back, or the same person moved.
        assertFalse(framing.isDue(MapFocus.Everything("today").intent))
        assertTrue(framing.isDue(MapFocus.Everything("yesterday").intent))
        framing.show(MapFocus.On(warsaw, "ola").intent)
        assertFalse(framing.isDue(MapFocus.On(LatLng(50.0, 20.0), "ola").intent))
    }

    @Test
    fun thePinsSpotFollowsThePanelWhileTheMapStaysStill() {
        val folded = PaddingValues(top = 80.dp, bottom = 120.dp)
        val open = PaddingValues(top = 80.dp, bottom = 420.dp)
        val by = freeMiddle(open) - freeMiddle(folded)
        assertEquals(DpOffset(0.dp, (-150).dp), by)

        // The world is 360 000 dp wide, so 1000 dp are a degree of longitude.
        val higher = warsaw.movedOnScreen(by, worldWidth = 360_000.0)

        assertNear(warsaw.longitude, higher.longitude)
        // 150 dp up are 0.15 degrees, narrower by the cosine of the latitude.
        assertNear(warsaw.latitude + 0.0913, higher.latitude, within = 0.0005)
        val back = higher.movedOnScreen(DpOffset.Zero - by, worldWidth = 360_000.0)
        assertNear(warsaw.latitude, back.latitude)
        assertNear(warsaw.longitude + 1, warsaw.movedOnScreen(DpOffset(1000.dp, 0.dp), 360_000.0).longitude)
    }

    @Test
    fun theCameraWaitsForAPanelStillOnItsWay() =
        runTest {
            var covered by mutableStateOf(PaddingValues(bottom = 0.dp))
            val framedIn = async { onceStill { covered } }

            for (height in 100..400 step 100) {
                delay(16)
                covered = PaddingValues(bottom = height.dp)
                Snapshot.sendApplyNotifications()
            }

            assertEquals(PaddingValues(bottom = 400.dp), framedIn.await())
        }

    private fun assertNear(
        expected: Double,
        actual: Double,
        within: Double = 0.0000001,
    ) = assertTrue(abs(expected - actual) < within, "$expected, not $actual")

    private val warsaw = LatLng(52.23, 21.01)
}
