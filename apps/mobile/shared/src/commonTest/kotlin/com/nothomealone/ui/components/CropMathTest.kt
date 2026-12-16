package com.nothomealone.ui.components

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class CropMathTest {
    private val diameter = 300f

    @Test
    fun centredAtTheSmallestZoomTheSquareIsTheMiddleOfTheShorterSide() {
        assertEquals(CropRect(left = 500, top = 0, size = 3000), CropView(4000, 3000).cropRect())
        assertEquals(CropRect(left = 0, top = 500, size = 3000), CropView(3000, 4000).cropRect())
    }

    @Test
    fun theSmallestScaleFitsTheShorterSideToTheCircle() {
        assertEquals(0.1f, minimumCropScale(4000, 3000, diameter))
        assertEquals(0.4f, maximumCropScale(4000, 3000, diameter))
        assertEquals(0.1f, CropView(4000, 3000).scale(diameter))
    }

    @Test
    fun thePhotoCannotBeDraggedOffTheCircleInAnyDirection() {
        val start = CropView(4000, 3000)
        val far = 100_000f
        for ((panX, panY) in listOf(far to 0f, -far to 0f, 0f to far, 0f to -far, far to far, -far to -far)) {
            val view = start.transformed(diameter, 0f, 0f, panX, panY, 1f)
            assertCovers(view)
        }
        val right = start.transformed(diameter, 0f, 0f, far, 0f, 1f)
        assertEquals(CropRect(left = 0, top = 0, size = 3000), right.cropRect())
        val left = start.transformed(diameter, 0f, 0f, -far, 0f, 1f)
        assertEquals(CropRect(left = 1000, top = 0, size = 3000), left.cropRect())
    }

    @Test
    fun aDragMovesThePhotoWithTheFinger() {
        // At 0.1 screen pixels per image pixel, 10 screen pixels to the right is 100 image pixels.
        val view = CropView(4000, 3000).transformed(diameter, 0f, 0f, 10f, 0f, 1f)
        assertEquals(CropRect(left = 400, top = 0, size = 3000), view.cropRect())
    }

    @Test
    fun zoomStaysBetweenCoveringTheCircleAndFourTimesThat() {
        val start = CropView(4000, 3000)
        assertEquals(1f, start.transformed(diameter, 0f, 0f, 0f, 0f, 0.1f).zoom)
        val zoomedIn = start.transformed(diameter, 0f, 0f, 0f, 0f, 100f)
        assertEquals(MAXIMUM_CROP_ZOOM, zoomedIn.zoom)
        assertEquals(CropRect(left = 1625, top = 1125, size = 750), zoomedIn.cropRect())
        assertEquals(MAXIMUM_CROP_ZOOM, zoomedIn.transformed(diameter, 0f, 0f, 0f, 0f, 2f).zoom)
    }

    @Test
    fun aPinchKeepsThePointUnderTheFingers() {
        // Doubling the zoom around a point 50 screen pixels right of the circle's centre keeps the
        // image pixel 500 right of the centre (2500) under it, so the centre moves to 2250.
        val view = CropView(4000, 3000).transformed(diameter, 50f, 0f, 0f, 0f, 2f)
        assertEquals(2f, view.zoom)
        assertEquals(2250f, view.centreX)
        assertEquals(1500f, view.centreY)
    }

    @Test
    fun turningLeftSwapsTheSidesAndCyclesThroughFourTurns() {
        var view = CropView(4000, 3000)
        val turns = mutableListOf(view.quarterTurns)
        repeat(4) {
            view = view.rotatedLeft()
            turns += view.quarterTurns
            assertCovers(view)
        }
        assertEquals(listOf(0, 1, 2, 3, 0), turns)
        val once = CropView(4000, 3000).rotatedLeft()
        assertEquals(3000, once.turnedWidth)
        assertEquals(4000, once.turnedHeight)
        assertEquals(CropRect(left = 0, top = 500, size = 3000), once.cropRect())
    }

    @Test
    fun turningLeftKeepsThePhotoPointUnderTheCircle() {
        // The upright pixel (x, y) is at (y, 4000 − x) once turned left.
        val view = CropView(4000, 3000, zoom = 4f, centreX = 1000f, centreY = 600f).rotatedLeft()
        assertEquals(1, view.quarterTurns)
        assertEquals(600f, view.centreX)
        assertEquals(3000f, view.centreY)
        assertEquals(CropRect(left = 225, top = 2625, size = 750), view.cropRect())
        val upright = view.rotatedLeft().rotatedLeft().rotatedLeft()
        assertEquals(0, upright.quarterTurns)
        assertEquals(1000f, upright.centreX)
        assertEquals(600f, upright.centreY)
    }

    @Test
    fun turningLeftMovesAPhotoAtTheEdgeBackOverTheCircle() {
        // The square at the right edge of a landscape photo turns to the top of the portrait one.
        val view = CropView(4000, 3000, centreX = 2500f).rotatedLeft()
        assertEquals(CropRect(left = 0, top = 0, size = 3000), view.cropRect())
        assertCovers(view)
    }

    @Test
    fun theSquareStaysInsideTheImageAfterExtremeGesturesOnOddSizes() {
        var view = CropView(4001, 2999)
        val steps =
            listOf(
                listOf(10f, -40f, 1e6f, -1e6f, 3.7f),
                listOf(-140f, 140f, -1e6f, 1e6f, 0.3f),
                listOf(0f, 0f, 1e6f, 1e6f, 1.9f),
            )
        repeat(3) {
            for ((centroidX, centroidY, panX, panY, zoom) in steps) {
                view = view.transformed(diameter, centroidX, centroidY, panX, panY, zoom)
                assertCovers(view)
            }
            view = view.rotatedLeft()
            assertCovers(view)
        }
    }

    private fun assertCovers(view: CropView) {
        val rect = view.cropRect()
        assertTrue(rect.size >= 1, "$rect has no size")
        assertTrue(rect.left >= 0 && rect.top >= 0, "$rect starts outside $view")
        assertTrue(rect.left + rect.size <= view.turnedWidth, "$rect ends right of $view")
        assertTrue(rect.top + rect.size <= view.turnedHeight, "$rect ends below $view")
        val half = view.cropSize / 2
        assertTrue(view.centreX - half >= -0.01f && view.centreX + half <= view.turnedWidth + 0.01f, "$view leaves the circle")
        assertTrue(view.centreY - half >= -0.01f && view.centreY + half <= view.turnedHeight + 0.01f, "$view leaves the circle")
    }
}
