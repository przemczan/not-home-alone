package com.nothomealone.ui.components

import kotlin.math.min
import kotlin.math.roundToInt

/** The square under [Crop]'s circle, in pixels of the full-size image as turned by the crop's quarter turns. */
data class CropRect(
    val left: Int,
    val top: Int,
    val size: Int,
)

/**
 * How far the photo can be zoomed in past the scale at which it just covers the circle. At 4× the
 * circle spans a quarter of the image's shorter side, which is still at least 128 source pixels for
 * any photo big enough for a 512 px avatar, so the avatar isn't scaled up from a blur.
 */
internal const val MAXIMUM_CROP_ZOOM: Float = 4f

/**
 * Where [Crop]'s circle sits on the photo, kept in the photo's own pixels rather than the screen's
 * so it doesn't depend on the viewport: the same crop survives a layout change, and [cropRect] is
 * known before the first layout.
 *
 * Coordinates are pixels of the full-size image after it is turned [quarterTurns] quarter turns
 * left (counter-clockwise): x grows to the right and y downwards on the turned image, whose size is
 * [turnedWidth] × [turnedHeight] (the upright size, swapped on odd turns). Turning the upright
 * image left once maps its pixel (x, y) to (y, imageWidth − x).
 *
 * [zoom] is relative to the smallest scale at which the photo covers the circle: 1 shows the
 * image's whole shorter side across the circle, [MAXIMUM_CROP_ZOOM] the most it zooms in. The
 * circle's bounding square is [cropSize] pixels wide, centred on ([centreX], [centreY]); a view made
 * through [clamped] or the transforms below always keeps that square inside the turned image, so
 * the photo always covers the circle.
 */
internal data class CropView(
    val imageWidth: Int,
    val imageHeight: Int,
    val quarterTurns: Int = 0,
    val zoom: Float = 1f,
    val centreX: Float = turnedWidth(imageWidth, imageHeight, quarterTurns) / 2f,
    val centreY: Float = turnedHeight(imageWidth, imageHeight, quarterTurns) / 2f,
) {
    init {
        require(imageWidth > 0 && imageHeight > 0) { "The image must have a size, not $imageWidth × $imageHeight" }
        require(quarterTurns in 0..3) { "Quarter turns must be 0 to 3, not $quarterTurns" }
    }

    val turnedWidth: Int get() = turnedWidth(imageWidth, imageHeight, quarterTurns)

    val turnedHeight: Int get() = turnedHeight(imageWidth, imageHeight, quarterTurns)

    /** The side of the circle's bounding square, in turned-image pixels. */
    val cropSize: Float get() = min(turnedWidth, turnedHeight) / zoom

    /** Screen pixels per full-size image pixel, for a circle [circleDiameter] screen pixels wide. */
    fun scale(circleDiameter: Float): Float = minimumCropScale(turnedWidth, turnedHeight, circleDiameter) * zoom

    /**
     * Where the turned image's centre sits relative to the circle's centre, in screen pixels, for a
     * circle [circleDiameter] screen pixels wide: x then y.
     */
    fun imageCentreOffset(circleDiameter: Float): Pair<Float, Float> {
        val scale = scale(circleDiameter)
        return (turnedWidth / 2f - centreX) * scale to (turnedHeight / 2f - centreY) * scale
    }

    /** This view with the zoom within its bounds and the circle's square moved back inside the image. */
    fun clamped(): CropView {
        val boundedZoom = zoom.coerceIn(1f, MAXIMUM_CROP_ZOOM)
        val half = min(turnedWidth, turnedHeight) / boundedZoom / 2f
        return copy(
            zoom = boundedZoom,
            centreX = centreX.coerceIn(half, turnedWidth - half),
            centreY = centreY.coerceIn(half, turnedHeight - half),
        )
    }

    /**
     * This view after one step of a drag and pinch on a circle [circleDiameter] screen pixels wide:
     * the fingers' centroid is at ([centroidX], [centroidY]) relative to the circle's centre, it moved
     * by ([panX], [panY]) and the pinch scaled by [zoomChange], all in screen pixels. The photo point
     * that was under the fingers stays under them, as far as the zoom and clamping allow.
     */
    fun transformed(
        circleDiameter: Float,
        centroidX: Float,
        centroidY: Float,
        panX: Float,
        panY: Float,
        zoomChange: Float,
    ): CropView {
        val scale = scale(circleDiameter)
        val newZoom = (zoom * zoomChange).coerceIn(1f, MAXIMUM_CROP_ZOOM)
        val newScale = scale * newZoom / zoom
        // The centroid reported is where the fingers are now; the photo point to keep under them is
        // the one that was under them before they moved by the pan.
        val photoX = centreX + (centroidX - panX) / scale
        val photoY = centreY + (centroidY - panY) / scale
        return copy(
            zoom = newZoom,
            centreX = photoX - centroidX / newScale,
            centreY = photoY - centroidY / newScale,
        ).clamped()
    }

    /**
     * This view with the photo turned a quarter turn left. The photo point under the circle's centre
     * stays there; the zoom is kept, as the shorter side, and so the scale, is the same either way.
     */
    fun rotatedLeft(): CropView =
        copy(
            quarterTurns = (quarterTurns + 1) % 4,
            centreX = centreY,
            centreY = turnedWidth - centreX,
        ).clamped()

    /**
     * The circle's bounding square in turned-image pixels, rounded to whole pixels and always a
     * square inside the turned image.
     */
    fun cropRect(): CropRect {
        val size = cropSize.roundToInt().coerceIn(1, min(turnedWidth, turnedHeight))
        val left = (centreX - size / 2f).roundToInt().coerceIn(0, turnedWidth - size)
        val top = (centreY - size / 2f).roundToInt().coerceIn(0, turnedHeight - size)
        return CropRect(left = left, top = top, size = size)
    }
}

/**
 * The smallest scale, in screen pixels per image pixel, at which an image of [width] × [height] (as
 * turned) covers a circle [circleDiameter] screen pixels wide: its shorter side spans the circle.
 */
internal fun minimumCropScale(
    width: Int,
    height: Int,
    circleDiameter: Float,
): Float = circleDiameter / min(width, height)

/** The largest scale the crop zooms to; see [MAXIMUM_CROP_ZOOM]. */
internal fun maximumCropScale(
    width: Int,
    height: Int,
    circleDiameter: Float,
): Float = minimumCropScale(width, height, circleDiameter) * MAXIMUM_CROP_ZOOM

private fun turnedWidth(
    imageWidth: Int,
    imageHeight: Int,
    quarterTurns: Int,
): Int = if (quarterTurns % 2 == 0) imageWidth else imageHeight

private fun turnedHeight(
    imageWidth: Int,
    imageHeight: Int,
    quarterTurns: Int,
): Int = if (quarterTurns % 2 == 0) imageHeight else imageWidth
