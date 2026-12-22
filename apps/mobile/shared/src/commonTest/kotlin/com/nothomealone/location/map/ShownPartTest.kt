package com.nothomealone.location.map

import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class ShownPartTest {
    private val folded = DpSize(360.dp, 600.dp)
    private val open = DpSize(360.dp, 300.dp)
    private val family = MapView(LatLng(52.23, 21.01), zoom = 13.0)

    @Test
    fun halfTheRoomZoomsOutOnceAndFoldingAgainGoesBack() {
        val shown = ShownPart()
        assertNull(shown.refit(family, folded))

        val opened = shown.refit(family, open)

        assertEquals(family.copy(zoom = 12.0), opened)
        assertEquals(family, shown.refit(opened!!, folded))
    }

    @Test
    fun theFirstPanelThatOpensRefitsAMapFramedAfterItsScreenWasLaidOut() {
        val shown = ShownPart()
        assertNull(shown.refit(null, folded))

        assertEquals(family.copy(zoom = 12.0), shown.refit(family, open))
    }

    @Test
    fun aPanelFoldedWhileTheMapIsStillMovingGoesBackToTheViewChosen() {
        val shown = ShownPart()
        shown.refit(family, folded)
        shown.refit(family, open)
        val halfway = family.copy(zoom = 12.5)
        shown.cutShort(halfway)

        assertEquals(family, shown.refit(halfway, folded))
    }

    @Test
    fun aViewMovedByHandIsTheOneKeptFromThenOn() {
        val shown = ShownPart()
        shown.refit(family, folded)
        shown.refit(family, open)
        val panned = MapView(LatLng(52.4, 21.2), zoom = 15.0)

        // Chosen while the panel was open, so there is room for it in both.
        assertNull(shown.refit(panned, folded))
        assertNull(shown.refit(panned, open))
    }
}
