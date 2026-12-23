package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import com.composeunstyled.Text
import com.composeunstyled.TextInput
import com.composeunstyled.UnstyledButton
import com.composeunstyled.UnstyledTextField
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_minus
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.mobile_components_quantity_less
import com.nothomealone.resources.mobile_components_quantity_more
import com.nothomealone.ui.theme.NhaFontSize
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/**
 * How many or how much, in a form in the dock's panel: the [label], then the amount between less and more. A tap
 * on the amount types one the buttons don't reach, such as 0.5. [onLess] or [onMore] is null when there is no
 * less or more to go to. [supporting] says what is counted, such as "weeks". At large text the amount goes under the label.
 */
@Composable
fun QuantityRow(
    label: String,
    icon: DrawableResource,
    state: TextFieldState,
    onLess: (() -> Unit)?,
    onMore: (() -> Unit)?,
    modifier: Modifier = Modifier,
    supporting: String? = null,
) {
    SteppedRow(label, icon, modifier, supporting) { Stepper(label, state, onLess, onMore) }
}

/**
 * A size that goes in steps, in a form in the dock's panel: the [label], then the [value] as it is said, such as
 * "150 m", between less and more. [onLess] or [onMore] is null at the end of the range. At large text the value goes
 * under the label.
 */
@Composable
fun StepRow(
    label: String,
    icon: DrawableResource,
    value: String,
    onLess: (() -> Unit)?,
    onMore: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    SteppedRow(label, icon, modifier) {
        Steps(label, onLess, onMore) {
            Text(
                text = value,
                style = amountStyle(),
                color = NhaTheme.colors.foreground,
                softWrap = false,
                modifier = Modifier.widthIn(min = NhaSpacing.space14).semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
    }
}

/** The [label] with its [icon], and the [stepper] at the row's end or, at large text, under it. */
@Composable
private fun SteppedRow(
    label: String,
    icon: DrawableResource,
    modifier: Modifier,
    supporting: String? = null,
    stepper: @Composable () -> Unit,
) {
    Column(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = NhaSpacing.space14)
                    .padding(horizontal = DesignLook.sidePadding, vertical = NhaSpacing.space1),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3Point5),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            LeadSlot { Icon(icon = icon, contentDescription = null, tint = NhaTheme.colors.foreground) }
            RowWords(title = label, supporting = supporting, value = null)
            if (!largeText) stepper()
        }
        if (largeText) {
            Box(
                modifier = Modifier.fillMaxWidth().padding(horizontal = DesignLook.sidePadding),
                contentAlignment = Alignment.CenterEnd,
            ) { stepper() }
        }
    }
}

@Composable
private fun Stepper(
    label: String,
    state: TextFieldState,
    onLess: (() -> Unit)?,
    onMore: (() -> Unit)?,
) {
    Steps(label, onLess, onMore) { Amount(label, state) }
}

@Composable
private fun Steps(
    label: String,
    onLess: (() -> Unit)?,
    onMore: (() -> Unit)?,
    amount: @Composable () -> Unit,
) {
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5), verticalAlignment = Alignment.CenterVertically) {
        StepButton(Res.drawable.ic_minus, stringResource(Res.string.mobile_components_quantity_less, label), onLess)
        amount()
        StepButton(Res.drawable.ic_plus, stringResource(Res.string.mobile_components_quantity_more, label), onMore)
    }
}

@Composable
private fun amountStyle(): TextStyle =
    NhaTheme.typography.body.copy(
        fontSize = NhaFontSize.textXl,
        fontWeight = NhaFontWeight.weightSemibold,
        fontFeatureSettings = "tnum",
        textAlign = TextAlign.Center,
    )

@Composable
private fun Amount(
    label: String,
    state: TextFieldState,
) {
    val colors = NhaTheme.colors
    // Narrow enough to leave the label whole beside it; a longer amount scrolls.
    val width = if (largeText) NhaSpacing.space24 else NhaSpacing.space14
    val style = amountStyle()
    val interactionSource = remember { MutableInteractionSource() }
    val focused by interactionSource.collectIsFocusedAsState()
    UnstyledTextField(
        state = state,
        interactionSource = interactionSource,
        accessibilityLabel = label,
        cursorBrush = SolidColor(colors.indicator),
        selectionColors = TextSelectionColors(handleColor = colors.indicator, backgroundColor = colors.ringHalo),
        textStyle = style,
        textColor = colors.foreground,
        lineLimits = TextFieldLineLimits.SingleLine,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
        modifier =
            Modifier
                .width(width)
                .heightIn(min = NhaSpacing.controlLg)
                // The buttons change it; what is typed is read out by itself.
                .semantics { if (!focused) liveRegion = LiveRegionMode.Polite },
    ) {
        Box(modifier = Modifier.heightIn(min = NhaSpacing.controlLg), contentAlignment = Alignment.Center) {
            TextInput(modifier = Modifier.fillMaxWidth())
        }
    }
}

/** A grey round button in a panel, such as less and more, or the month before; greyed with nothing to do ([onClick] null). */
@Composable
internal fun StepButton(
    icon: DrawableResource,
    label: String,
    onClick: (() -> Unit)?,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    UnstyledButton(
        onClick = { onClick?.invoke() },
        enabled = onClick != null,
        role = Role.Button,
        interactionSource = interactionSource,
        contentPadding = PaddingValues(NhaSpacing.space0),
        modifier =
            Modifier
                .size(NhaSpacing.controlLg)
                .then(if (onClick == null) Modifier.alpha(DisabledAlpha) else Modifier)
                .nhaFocusRing(interactionSource, CircleShape)
                .clip(CircleShape)
                .background(if (pressed) NhaTheme.colors.accentPressed else DesignLook.fill),
    ) {
        Icon(icon = icon, contentDescription = label, size = NhaSpacing.space5, tint = NhaTheme.colors.foreground)
    }
}
