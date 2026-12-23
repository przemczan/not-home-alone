package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Canvas
import androidx.compose.ui.graphics.ClipOp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_components_crop_move_down
import com.nothomealone.resources.mobile_components_crop_move_left
import com.nothomealone.resources.mobile_components_crop_move_right
import com.nothomealone.resources.mobile_components_crop_move_up
import com.nothomealone.resources.mobile_components_crop_zoom_in
import com.nothomealone.resources.mobile_components_crop_zoom_out
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.DarkColors
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.ThemeMode
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.math.min

/**
 * The state of a [Crop]: how the photo of [imageWidth] × [imageHeight] full-size pixels (upright, as
 * decoded) is turned, zoomed and moved under the circle. Hoist it so the screen can read [cropRect]
 * and [quarterTurns] when the member is done, and call [rotate] from its rotate button.
 *
 * To make the avatar, turn the full-size image [quarterTurns] quarter turns left (counter-clockwise),
 * then cut [cropRect] out of the turned image: its pixels are the turned image's, with the origin at
 * its top left, x to the right and y downwards. Turning left once maps the upright pixel (x, y) to
 * (y, imageWidth − x) and makes the image imageHeight wide and imageWidth high.
 */
@Stable
class CropState(
    val imageWidth: Int,
    val imageHeight: Int,
) {
    internal var view: CropView by mutableStateOf(CropView(imageWidth, imageHeight))
        private set

    /** How many quarter turns left the photo is turned, 0 to 3. */
    val quarterTurns: Int get() = view.quarterTurns

    /** The square under the circle, in pixels of the full-size image turned [quarterTurns] times left. */
    val cropRect: CropRect get() = view.cropRect()

    /** Turns the photo a quarter turn left, keeping the point under the circle's centre where it can. */
    fun rotate() {
        view = view.rotatedLeft()
    }

    internal fun transform(
        circleDiameter: Float,
        centroidFromCircleCentre: Offset,
        pan: Offset,
        zoomChange: Float,
    ) {
        view =
            view.transformed(
                circleDiameter = circleDiameter,
                centroidX = centroidFromCircleCentre.x,
                centroidY = centroidFromCircleCentre.y,
                panX = pan.x,
                panY = pan.y,
                zoomChange = zoomChange,
            )
    }

    internal companion object {
        /** Keeps the turn, zoom and position across the activity being recreated, such as on turning the phone. */
        val Saver: Saver<CropState, Any> =
            listSaver(
                save = { state ->
                    with(state.view) { listOf(imageWidth, imageHeight, quarterTurns, zoom, centreX, centreY) }
                },
                restore = { saved ->
                    CropState(imageWidth = saved[0] as Int, imageHeight = saved[1] as Int).apply {
                        view =
                            view
                                .copy(
                                    quarterTurns = saved[2] as Int,
                                    zoom = saved[3] as Float,
                                    centreX = saved[4] as Float,
                                    centreY = saved[5] as Float,
                                ).clamped()
                    }
                },
            )
    }
}

/**
 * A [CropState] for a full-size upright image of [imageWidth] × [imageHeight] pixels, fresh for each new
 * size, and kept as the member left it when the activity is recreated.
 */
@Composable
fun rememberCropState(
    imageWidth: Int,
    imageHeight: Int,
): CropState = rememberSaveable(imageWidth, imageHeight, saver = CropState.Saver) { CropState(imageWidth, imageHeight) }

/**
 * The photo crop of the crop screen (4.3): a still circle over the photo, which the member drags and
 * pinches under it. The photo can't be moved or zoomed out so far that it leaves any of the circle
 * uncovered, and zooms in up to [MAXIMUM_CROP_ZOOM] times past that. [CropState.rotate] turns it a
 * quarter turn left.
 *
 * [image] is a preview of the full-size image [state] was made for, of any size but the same aspect
 * ratio, upright; it is drawn turned and scaled so that the full-size pixels line up with
 * [CropState.cropRect]. The circle is centred and as wide as the smaller of the crop's width and
 * height less a margin each side; outside it the photo is dimmed, and a thin white line traces it.
 * The colours are the dark theme's, as the crop screen is dark in both themes. The crop fills the
 * size it is given and draws nothing outside it. Screen readers move and zoom it with actions of its own.
 */
@Composable
fun Crop(
    image: ImageBitmap,
    state: CropState,
    contentDescription: String?,
    modifier: Modifier = Modifier,
) {
    val moves = moveActions(state)
    Box(
        modifier =
            modifier
                .clipToBounds()
                .semantics {
                    if (contentDescription != null) this.contentDescription = contentDescription
                    role = Role.Image
                    customActions = moves
                }.pointerInput(state) {
                    detectTransformGestures { centroid, pan, zoom, _ ->
                        val viewport = Size(size.width.toFloat(), size.height.toFloat())
                        state.transform(
                            circleDiameter = circleDiameter(viewport),
                            centroidFromCircleCentre = centroid - viewport.center(),
                            pan = pan,
                            zoomChange = zoom,
                        )
                    }
                }.drawBehind {
                    val view = state.view
                    val diameter = circleDiameter(size)
                    if (diameter <= 0f) return@drawBehind
                    val circleCentre = size.center()
                    val scale = view.scale(diameter)
                    val (offsetX, offsetY) = view.imageCentreOffset(diameter)
                    val previewScale = scale * state.imageWidth / image.width
                    withTransform({
                        translate(circleCentre.x + offsetX, circleCentre.y + offsetY)
                        // Compose turns clockwise for positive degrees; the crop turns left.
                        rotate(degrees = -90f * view.quarterTurns, pivot = Offset.Zero)
                        scale(previewScale, previewScale, pivot = Offset.Zero)
                    }) {
                        drawImage(image, topLeft = Offset(-image.width / 2f, -image.height / 2f))
                    }
                    val circle = Path().apply { addOval(Rect(circleCentre, diameter / 2)) }
                    clipPath(circle, clipOp = ClipOp.Difference) {
                        drawRect(DarkColors.overlay)
                    }
                    drawCircle(
                        color = Color.White,
                        radius = diameter / 2,
                        center = circleCentre,
                        style = Stroke(width = CIRCLE_LINE_WIDTH.toPx()),
                    )
                },
    )
}

/** Moving and zooming the photo a step at a time, for who can't drag or pinch it. */
@Composable
private fun moveActions(state: CropState): List<CustomAccessibilityAction> {
    @Composable
    fun action(
        label: StringResource,
        pan: Offset = Offset.Zero,
        zoom: Float = 1f,
    ) = CustomAccessibilityAction(stringResource(label)) {
        // In shares of the circle, so a step doesn't depend on the screen.
        state.transform(circleDiameter = 1f, centroidFromCircleCentre = Offset.Zero, pan = pan, zoomChange = zoom)
        true
    }
    return listOf(
        action(Res.string.mobile_components_crop_zoom_in, zoom = ZOOM_STEP),
        action(Res.string.mobile_components_crop_zoom_out, zoom = 1 / ZOOM_STEP),
        action(Res.string.mobile_components_crop_move_left, pan = Offset(-MOVE_STEP, 0f)),
        action(Res.string.mobile_components_crop_move_right, pan = Offset(MOVE_STEP, 0f)),
        action(Res.string.mobile_components_crop_move_up, pan = Offset(0f, -MOVE_STEP)),
        action(Res.string.mobile_components_crop_move_down, pan = Offset(0f, MOVE_STEP)),
    )
}

/** How much closer or further one zoom action goes. */
private const val ZOOM_STEP = 1.25f

/** How far one move action takes the photo, as a share of the circle's width. */
private const val MOVE_STEP = 0.1f

private val CIRCLE_MARGIN = NhaSpacing.space10

private val CIRCLE_LINE_WIDTH = 2.dp

private fun Size.center(): Offset = Offset(width / 2, height / 2)

private fun Density.circleDiameter(viewport: Size): Float = min(viewport.width, viewport.height) - 2 * CIRCLE_MARGIN.toPx()

/** A crop over a made-up landscape photo, turned once. */
@Composable
internal fun CropSamples() {
    val image =
        remember {
            ImageBitmap(400, 300).also { bitmap ->
                val canvas = Canvas(bitmap)
                val colors = listOf(Color(0xFF3B82F6), Color(0xFFF59E0B), Color(0xFF10B981), Color(0xFFEC4899))
                colors.forEachIndexed { index, color ->
                    canvas.drawRect(index * 100f, 0f, index * 100f + 100f, 300f, Paint().apply { this.color = color })
                }
            }
        }
    val state = remember { CropState(imageWidth = 4000, imageHeight = 3000).apply { rotate() } }
    Crop(
        image = image,
        state = state,
        contentDescription = null,
        modifier = Modifier.fillMaxWidth().height(320.dp).background(DarkColors.background),
    )
}

@Preview
@Composable
private fun CropPreview() {
    ComponentPreview(mode = ThemeMode.Dark) { CropSamples() }
}
