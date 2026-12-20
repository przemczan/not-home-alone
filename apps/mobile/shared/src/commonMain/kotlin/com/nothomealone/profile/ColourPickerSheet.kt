package com.nothomealone.profile

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.drag
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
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
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.IntSize
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_colours_hex
import com.nothomealone.resources.common_colours_hex_invalid
import com.nothomealone.resources.common_colours_picker_apply
import com.nothomealone.resources.common_colours_picker_cancel
import com.nothomealone.resources.common_colours_picker_hue
import com.nothomealone.resources.common_colours_picker_shade
import com.nothomealone.resources.common_colours_picker_title
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.theme.Hsv
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.Rgb
import com.nothomealone.ui.theme.normaliseHexColour
import com.nothomealone.ui.theme.toColor
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/**
 * "Pick your colour": a square of saturation and brightness over a hue slider, a preview of the colour and
 * its code, which may be typed instead (`#rrggbb`, in either case). "Use this colour" hands [onColourChosen]
 * the code in lowercase and closes; Cancel, or closing the sheet, leaves the colour as it was. Each opening
 * starts from [initial], the member's colour now.
 */
@Composable
internal fun ColourPickerSheet(
    state: BottomSheetState,
    initial: Rgb,
    onColourChosen: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    // Hue and saturation are kept apart from the code, so a grey or black keeps the hue the slider is at.
    var hsv by remember { mutableStateOf(initial.toHsv()) }
    val code = rememberTextFieldState(initial.toHex())
    val typed = normaliseHexColour(code.text.toString())

    fun reset() {
        hsv = initial.toHsv()
        code.setTextAndPlaceCursorAtEnd(initial.toHex())
    }

    fun moveTo(picked: Hsv) {
        hsv = picked
        code.setTextAndPlaceCursorAtEnd(picked.toRgb().toHex())
    }

    fun closeThen(action: () -> Unit) {
        action()
        scope.launch { state.hide() }
    }
    // A new colour, once one is chosen, is where the next opening starts.
    LaunchedEffect(initial) { reset() }
    // A code typed in full moves the square and the slider to it.
    LaunchedEffect(code) {
        snapshotFlow { normaliseHexColour(code.text.toString()) }.collect { hex ->
            val rgb = hex?.let(Rgb::parse)
            if (rgb != null && hex != hsv.toRgb().toHex()) hsv = rgb.toHsv()
        }
    }

    BottomSheet(
        state = state,
        onDismiss = ::reset,
        title = stringResource(Res.string.common_colours_picker_title),
        footer = {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
                Button(
                    text = stringResource(Res.string.common_colours_picker_cancel),
                    onClick = { scope.launch { state.hide() } },
                    variant = ButtonVariant.Secondary,
                    modifier = Modifier.weight(1f),
                )
                Button(
                    text = stringResource(Res.string.common_colours_picker_apply),
                    onClick = { typed?.let { closeThen { onColourChosen(it) } } },
                    enabled = typed != null,
                    modifier = Modifier.weight(1f),
                )
            }
        },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            ShadeSquare(hsv = hsv, onChange = ::moveTo)
            HueSlider(hue = hsv.hue, onChange = { moveTo(hsv.copy(hue = it)) })
            CodeRow(code = code, preview = (typed?.let(Rgb::parse) ?: hsv.toRgb()).toColor(), valid = typed != null)
        }
    }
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

/** The colour as it will look beside its code, which may be typed; a code that isn't `#rrggbb` says so. */
@Composable
private fun CodeRow(
    code: TextFieldState,
    preview: Color,
    valid: Boolean,
) {
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3), verticalAlignment = Alignment.Top) {
        Field(
            label = stringResource(Res.string.common_colours_hex),
            error = if (valid) null else stringResource(Res.string.common_colours_hex_invalid),
            modifier = Modifier.weight(1f),
        ) { control ->
            Input(
                state = code,
                field = control,
                inputTransformation = InputTransformation.maxLength(CODE_MAX_LENGTH),
                keyboardOptions =
                    KeyboardOptions(
                        capitalization = KeyboardCapitalization.None,
                        autoCorrectEnabled = false,
                        keyboardType = KeyboardType.Ascii,
                        imeAction = ImeAction.Done,
                    ),
            )
        }
        // Level with the input, under the field's label.
        Box(
            modifier =
                Modifier
                    .padding(top = NhaSpacing.space6)
                    .size(NhaSpacing.controlMd)
                    .clip(CircleShape)
                    .background(preview)
                    .border(NhaBorderWidth.borderWidth, NhaTheme.colors.border, CircleShape),
        )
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

/** `#` and six hex digits. */
private const val CODE_MAX_LENGTH = 7
