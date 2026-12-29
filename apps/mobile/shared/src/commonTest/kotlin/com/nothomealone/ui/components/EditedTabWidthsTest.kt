package com.nothomealone.ui.components

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class EditedTabWidthsTest {
    private val stays = listOf(true, false, false, true)

    @Test
    fun tabsThatStayAreNarrowAndTheOthersShareTheRest() {
        assertEquals(listOf(48, 100, 100, 54), editedTabWidths(listOf(30, 60, 70, 50), stays, room = 302, gap = 4, narrowest = 48))
    }

    @Test
    fun labelsThatDoNotFitGiveNoWidths() {
        assertNull(editedTabWidths(listOf(30, 90, 95, 50), stays, room = 280, gap = 4, narrowest = 48))
    }
}
