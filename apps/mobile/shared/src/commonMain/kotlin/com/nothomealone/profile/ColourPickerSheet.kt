package com.nothomealone.profile

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_colours_hex
import com.nothomealone.resources.common_colours_hex_invalid
import com.nothomealone.resources.common_colours_picker_apply
import com.nothomealone.resources.common_colours_picker_cancel
import com.nothomealone.resources.common_colours_picker_title
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.Rgb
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
    val picker = rememberColourPickerState(initial)
    val typed = picker.typed

    fun closeThen(action: () -> Unit) {
        action()
        scope.launch { state.hide() }
    }
    BottomSheet(
        state = state,
        onDismiss = { picker.startFrom(initial) },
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
            ColourArea(picker)
            CodeRow(code = picker.code, preview = picker.colour.toColor(), valid = typed != null)
        }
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

/** `#` and six hex digits. */
internal const val CODE_MAX_LENGTH = 7
