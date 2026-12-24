package com.nothomealone.profile

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.drag
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.unit.IntSize
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_colours_picker_hue
import com.nothomealone.resources.common_colours_picker_shade
import com.nothomealone.ui.theme.Hsv
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.Rgb
import com.nothomealone.ui.theme.normaliseHexColour
import com.nothomealone.ui.theme.toColor
import org.jetbrains.compose.resources.stringResource

/**
 * A colour being picked, on the square and the slider or by its [code]. The hue and the saturation are kept apart from
 * the code, so a grey or black keeps the hue the slider is at.
 */
@Stable
internal class ColourPickerState(
    initial: Rgb,
    val code: TextFieldState,
) {
    var hsv by mutableStateOf(initial.toHsv())
        private set

    /** The code as typed, in lowercase, or null while it isn't `#rrggbb`. */
    val typed: String? get() = normaliseHexColour(code.text.toString())

    /** The colour now: the last one there was while the code isn't one. */
    val colour: Rgb get() = typed?.let(Rgb::parse) ?: hsv.toRgb()

    fun startFrom(colour: Rgb) {
        hsv = colour.toHsv()
        code.setTextAndPlaceCursorAtEnd(colour.toHex())
    }

    fun moveTo(picked: Hsv) {
        hsv = picked
        code.setTextAndPlaceCursorAtEnd(picked.toRgb().toHex())
    }

    /** A code typed in full moves the square and the slider to it. */
    suspend fun followCode() =
        snapshotFlow { typed }.collect { hex ->
            val rgb = hex?.let(Rgb::parse)
            if (rgb != null && hex != hsv.toRgb().toHex()) hsv = rgb.toHsv()
        }
}

/** A [ColourPickerState] at [initial], and there again once another colour was chosen. */
@Composable
internal fun rememberColourPickerState(initial: Rgb): ColourPickerState {
    val code = rememberTextFieldState(initial.toHex())
    val picker = remember { ColourPickerState(initial, code) }
    LaunchedEffect(initial) { picker.startFrom(initial) }
    LaunchedEffect(picker) { picker.followCode() }
    return picker
}

/** The square of shades over the hue slider. The code, which may be typed, is the way for who can't drag on them. */
@Composable
internal fun ColourArea(picker: ColourPickerState) {
    ShadeSquare(hsv = picker.hsv, onChange = picker::moveTo)
    HueSlider(hue = picker.hsv.hue, onChange = { picker.moveTo(picker.hsv.copy(hue = it)) })
}

/** The square of the hue's shades: saturation from left to right, brightness from top to bottom. */
@Composable
private fun ShadeSquare(
    hsv: Hsv,
    onChange: (Hsv) -> Unit,
) {
    val current by rememberUpdatedState(hsv)
    val currentOnChange by rememberUpdatedState(onChange)
    val description = stringResource(Res.string.common_colours_picker_shade)
    val hueColour = Hsv(hsv.hue, 1f, 1f).toRgb().toColor()
    Canvas(
        modifier =
            Modifier
                .fillMaxWidth()
                .aspectRatio(SHADE_ASPECT)
                .clip(RoundedCornerShape(NhaRadius.md))
                .semantics { contentDescription = description }
                .pointerInput(Unit) {
                    trackPointer { position, size ->
                        val saturation = (position.x / size.width).coerceIn(0f, 1f)
                        val value = 1f - (position.y / size.height).coerceIn(0f, 1f)
                        currentOnChange(current.copy(saturation = saturation, value = value))
                    }
                },
    ) {
        drawRect(hueColour)
        drawRect(Brush.horizontalGradient(listOf(Color.White, Color.White.copy(alpha = 0f))))
        drawRect(Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0f), Color.Black)))
        drawThumb(Offset(hsv.saturation * size.width, (1f - hsv.value) * size.height))
    }
}

/** The hue, round the colour wheel from red back to red, in a 48 dp target. */
@Composable
private fun HueSlider(
    hue: Float,
    onChange: (Float) -> Unit,
) {
    val currentOnChange by rememberUpdatedState(onChange)
    val description = stringResource(Res.string.common_colours_picker_hue)
    val rainbow = remember { (0..HUE_STOPS).map { Hsv(it * FULL_TURN / HUE_STOPS, 1f, 1f).toRgb().toColor() } }
    Canvas(
        modifier =
            Modifier
                .fillMaxWidth()
                .height(NhaSpacing.space12)
                .semantics {
                    contentDescription = description
                    progressBarRangeInfo = ProgressBarRangeInfo(hue, 0f..FULL_TURN)
                    setProgress { target ->
                        currentOnChange(target.coerceIn(0f, FULL_TURN))
                        true
                    }
                }.pointerInput(Unit) {
                    trackPointer { position, size -> currentOnChange((position.x / size.width).coerceIn(0f, 1f) * FULL_TURN) }
                },
    ) {
        val track = NhaSpacing.space4.toPx()
        val top = (size.height - track) / 2
        drawRoundRect(
            brush = Brush.horizontalGradient(rainbow),
            topLeft = Offset(0f, top),
            size = size.copy(height = track),
            cornerRadius = CornerRadius(track / 2),
        )
        drawThumb(Offset(hue / FULL_TURN * size.width, size.height / 2))
    }
}

/** Follows a finger from where it lands until it lifts, handing each position and the area's size to [onMove]. */
private suspend fun PointerInputScope.trackPointer(onMove: (Offset, IntSize) -> Unit) {
    awaitEachGesture {
        val down = awaitFirstDown()
        down.consume()
        onMove(down.position, size)
        drag(down.id) { change ->
            change.consume()
            onMove(change.position, size)
        }
    }
}

/** The ring that marks the chosen point: white, outlined in black so it shows on any colour. */
private fun DrawScope.drawThumb(center: Offset) {
    val radius = NhaSpacing.space2Point5.toPx()
    drawCircle(Color.White, radius = radius, center = center, style = Stroke(width = NhaSpacing.space1.toPx()))
    drawCircle(
        Color.Black.copy(alpha = THUMB_OUTLINE_ALPHA),
        radius = radius + NhaSpacing.space0Point5.toPx(),
        center = center,
        style = Stroke(NhaBorderWidth.borderWidth.toPx()),
    )
}

private const val SHADE_ASPECT = 2f
private const val FULL_TURN = 360f
private const val HUE_STOPS = 6
private const val THUMB_OUTLINE_ALPHA = 0.4f
