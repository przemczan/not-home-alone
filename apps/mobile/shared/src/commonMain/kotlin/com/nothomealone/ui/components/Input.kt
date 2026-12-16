package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.KeyboardActionHandler
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.DpOffset
import com.composeunstyled.Text
import com.composeunstyled.TextInput
import com.composeunstyled.UnstyledTextField
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_search
import com.nothomealone.resources.mobile_catalogue_input_address
import com.nothomealone.resources.mobile_catalogue_input_address_label
import com.nothomealone.resources.mobile_catalogue_input_disabled
import com.nothomealone.resources.mobile_catalogue_input_email
import com.nothomealone.resources.mobile_catalogue_input_email_label
import com.nothomealone.resources.mobile_catalogue_input_invalid_address
import com.nothomealone.resources.mobile_catalogue_input_invalid_address_label
import com.nothomealone.resources.mobile_catalogue_input_prefix
import com.nothomealone.resources.mobile_catalogue_input_search
import com.nothomealone.resources.mobile_components_input_invalid
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/**
 * A text input on Unstyled TextField: a bordered card at least 48 dp high with body text, an optional
 * [leadingIcon] and a fixed [prefix] (such as `https://`) in the muted colour that is not part of the
 * text, and the [placeholder] while empty. Focused, its border turns the ring colour with a halo
 * around it; [isError] makes the border red; [readOnly] sinks it and drops its shadow. While not
 * [enabled] it sinks and fades to the design's disabled opacity. It grows with the font scale and,
 * when not [singleLine], with its lines.
 *
 * Inside a [Field], pass the field's [FieldControl] as [field]: the field's label becomes the input's
 * content description and its error the input's semantics error (and the red border). Outside a field,
 * [contentDescription] names it for screen readers.
 *
 * The caller holds the text as a [TextFieldState], which Unstyled TextField edits directly: remember
 * one with `rememberTextFieldState()` or keep it in the screen's model, and read its `text`. To limit
 * or filter what can be typed (digits only, a maximum length), pass an [inputTransformation]: it
 * changes an edit before the field shows it.
 */
@Composable
fun Input(
    state: TextFieldState,
    modifier: Modifier = Modifier,
    field: FieldControl? = null,
    placeholder: String? = null,
    prefix: String? = null,
    leadingIcon: DrawableResource? = null,
    enabled: Boolean = true,
    readOnly: Boolean = false,
    isError: Boolean = false,
    singleLine: Boolean = true,
    contentDescription: String? = null,
    inputTransformation: InputTransformation? = null,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    onKeyboardAction: KeyboardActionHandler? = null,
) {
    val colors = NhaTheme.colors
    val typography = NhaTheme.typography
    val interactionSource = remember { MutableInteractionSource() }
    val focused by interactionSource.collectIsFocusedAsState()
    val shape = RoundedCornerShape(NhaRadius.md)

    val errorMessage = field?.error ?: if (isError) stringResource(Res.string.mobile_components_input_invalid) else null
    val sunken = readOnly || !enabled
    val borderColor =
        when {
            !enabled -> colors.border
            errorMessage != null -> colors.destructive
            focused -> colors.ring
            readOnly -> colors.border
            else -> colors.input
        }
    // The design's focus halo is 3 dp wide; NhaSpacing.space0Point5 (2 dp) is the nearest token.
    val halo = Shadow(radius = NhaSpacing.space0, color = colors.ringHalo, spread = NhaSpacing.space0Point5, offset = DpOffset.Zero)
    val shadows =
        when {
            enabled && focused && errorMessage == null -> listOf(halo)
            sunken -> emptyList()
            else -> NhaTheme.shadows.xs
        }

    UnstyledTextField(
        state = state,
        enabled = enabled,
        readOnly = readOnly,
        accessibilityLabel = field?.label ?: contentDescription,
        interactionSource = interactionSource,
        cursorBrush = SolidColor(colors.indicator),
        selectionColors = TextSelectionColors(handleColor = colors.indicator, backgroundColor = colors.ringHalo),
        textStyle = typography.body,
        textColor = colors.foreground,
        lineLimits = if (singleLine) TextFieldLineLimits.SingleLine else TextFieldLineLimits.Default,
        inputTransformation = inputTransformation,
        keyboardOptions = keyboardOptions,
        onKeyboardAction = onKeyboardAction,
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.controlLg)
                .semantics { if (errorMessage != null) error(errorMessage) }
                .then(if (enabled) Modifier else Modifier.alpha(DisabledAlpha))
                .then(shadows.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })
                .background(if (sunken) colors.muted else colors.card, shape)
                .border(NhaBorderWidth.borderWidth, borderColor, shape),
    ) {
        Row(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = NhaSpacing.controlLg)
                    .padding(
                        horizontal = NhaSpacing.space3Point5,
                        vertical = if (singleLine) NhaSpacing.space2 else NhaSpacing.space3,
                    ),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5),
            verticalAlignment = if (singleLine) Alignment.CenterVertically else Alignment.Top,
        ) {
            if (leadingIcon != null) {
                Icon(icon = leadingIcon, contentDescription = null, size = NhaSpacing.space5, tint = colors.mutedForeground)
            }
            if (prefix != null) {
                Text(text = prefix, style = typography.body, color = colors.mutedForeground)
            }
            TextInput(
                modifier = Modifier.weight(1f),
                placeholder =
                    placeholder?.let { text ->
                        { Text(text = text, style = typography.body, color = colors.subtleForeground, maxLines = 1) }
                    },
            )
        }
    }
}

/** Inputs with a placeholder and icon, with the `https://` prefix, with an error, read-only and disabled. */
@Composable
internal fun InputSamples() {
    val prefix = stringResource(Res.string.mobile_catalogue_input_prefix)
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
        Input(
            state = rememberTextFieldState(),
            placeholder = stringResource(Res.string.mobile_catalogue_input_search),
            leadingIcon = Res.drawable.ic_search,
            contentDescription = stringResource(Res.string.mobile_catalogue_input_search),
        )
        Input(
            state = rememberTextFieldState(stringResource(Res.string.mobile_catalogue_input_address)),
            prefix = prefix,
            contentDescription = stringResource(Res.string.mobile_catalogue_input_address_label),
        )
        Input(
            state = rememberTextFieldState(stringResource(Res.string.mobile_catalogue_input_invalid_address)),
            prefix = prefix,
            isError = true,
            contentDescription = stringResource(Res.string.mobile_catalogue_input_invalid_address_label),
        )
        Input(
            state = rememberTextFieldState(stringResource(Res.string.mobile_catalogue_input_email)),
            readOnly = true,
            contentDescription = stringResource(Res.string.mobile_catalogue_input_email_label),
        )
        Input(
            state = rememberTextFieldState(),
            placeholder = stringResource(Res.string.mobile_catalogue_input_disabled),
            enabled = false,
        )
    }
}

@Preview
@Composable
private fun InputPreview() {
    ComponentPreview { InputSamples() }
}
