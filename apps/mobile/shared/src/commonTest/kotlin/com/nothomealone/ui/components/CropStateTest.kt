package com.nothomealone.ui.components

import androidx.compose.runtime.saveable.SaverScope
import androidx.compose.ui.geometry.Offset
import kotlin.test.Test
import kotlin.test.assertEquals

class CropStateTest {
    @Test
    fun theTurnZoomAndPositionSurviveSavingAndRestoring() {
        val state =
            CropState(imageWidth = 4000, imageHeight = 3000).apply {
                rotate()
                transform(circleDiameter = 300f, centroidFromCircleCentre = Offset.Zero, pan = Offset(10f, -20f), zoomChange = 2f)
            }

        val saved = with(CropState.Saver) { SaverScope { true }.save(state) }
        val restored = CropState.Saver.restore(saved!!)!!

        assertEquals(state.view, restored.view)
        assertEquals(state.cropRect, restored.cropRect)
        assertEquals(1, restored.quarterTurns)
    }
}
