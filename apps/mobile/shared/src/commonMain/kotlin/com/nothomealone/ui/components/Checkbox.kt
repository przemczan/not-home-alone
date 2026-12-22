package com.nothomealone.ui.components

import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.CheckboxScope
import com.composeunstyled.CheckedIndicator
import com.composeunstyled.Text
import com.composeunstyled.UnstyledCheckbox
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.mobile_catalogue_checkbox_bread
import com.nothomealone.resources.mobile_catalogue_checkbox_butter
import com.nothomealone.resources.mobile_catalogue_checkbox_done_by_jan
import com.nothomealone.resources.mobile_catalogue_checkbox_eggs
import com.nothomealone.resources.mobile_catalogue_checkbox_milk
import com.nothomealone.resources.mobile_catalogue_checkbox_unlabelled
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.minimumTouchTarget
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.stringResource

/** The shape of a [Checkbox]. */
enum class CheckboxShape {
    /** A 24 dp rounded square: settings and forms. */
    Square,

    /** A 28 dp circle: list items and tasks. */
    Round,
}

/**
 * A checkbox on Unstyled Checkbox: a [CheckboxShape.Square] or [CheckboxShape.Round] box with a 2 dp
 * border that fills with the indicator colour and shows a check when [checked]. [queued] draws its
 * border dashed, for an item whose change is waiting to be sent.
 *
 * With [showLabel] the [label] (body text) follows the box and the whole row, at least 48 dp high, is
 * the checkbox: one node with the Checkbox role, its state, disabled and the label. With
 * `showLabel = false`, for a [ListRow]'s slot, only the box shows, in a 48 × 48 dp target, and the
 * [label] is its content description. A [large] one is for a row read at arm's length. While not [enabled] it fades to the design's disabled opacity.
 */
@Composable
fun Checkbox(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    shape: CheckboxShape = CheckboxShape.Square,
    queued: Boolean = false,
    enabled: Boolean = true,
    showLabel: Boolean = true,
    large: Boolean = false,
) {
    val interactionSource = remember { MutableInteractionSource() }

    UnstyledCheckbox(
        checked = checked,
        onCheckedChange = onCheckedChange,
        enabled = enabled,
        interactionSource = interactionSource,
        accessibilityLabel = if (showLabel) null else label,
        modifier = if (enabled) modifier else modifier.alpha(DisabledAlpha),
    ) {
        if (showLabel) {
            Row(
                // At least 48 dp both ways, so a row with a short label is still a full target.
                modifier = Modifier.minimumTouchTarget(),
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CheckboxBox(checked, shape, queued, large, interactionSource)
                Text(text = label, style = NhaTheme.typography.body, color = NhaTheme.colors.foreground)
            }
        } else {
            Box(modifier = Modifier.minimumTouchTarget(), contentAlignment = Alignment.Center) {
                CheckboxBox(checked, shape, queued, large, interactionSource)
            }
        }
    }
}

// The square's radius is NhaRadius.xs (6 dp): the design's radius-md of its older, smaller scale.
@Composable
private fun CheckboxScope.CheckboxBox(
    checked: Boolean,
    shape: CheckboxShape,
    queued: Boolean,
    large: Boolean,
    interactionSource: MutableInteractionSource,
) {
    val colors = NhaTheme.colors
    val round = shape == CheckboxShape.Round
    val outline = if (round) CircleShape else RoundedCornerShape(NhaRadius.xs)
    val boxSize =
        when {
            large -> NhaSpacing.space8
            round -> NhaSpacing.space7
            else -> NhaSpacing.space6
        }
    // In the new design a tick is never orange (docs/mobile-app/ui-guidelines.md, section 8).
    val newDesign = LocalDesignSurface.current != null
    val checkedColor = if (newDesign) colors.primary else colors.indicator
    val checkColor = if (newDesign) colors.primaryForeground else colors.brandForeground
    val borderColor = if (checked) checkedColor else colors.input
    val borderWidth = NhaSpacing.space0Point5
    val edge =
        if (queued) {
            Modifier.dashedBorder(borderColor, round)
        } else {
            Modifier.border(borderWidth, borderColor, outline)
        }

    Box(
        modifier =
            Modifier
                .size(boxSize)
                .nhaFocusRing(interactionSource, outline)
                .background(if (checked) checkedColor else colors.card, outline)
                .then(edge),
        contentAlignment = Alignment.Center,
    ) {
        CheckedIndicator(
            enter = fadeIn(tween(NhaDuration.durationFast, easing = NhaEasing.easeOut)),
            exit = fadeOut(tween(NhaDuration.durationExit, easing = NhaEasing.easeIn)),
        ) {
            Icon(
                icon = Res.drawable.ic_check,
                contentDescription = null,
                size = if (round) NhaSpacing.space4Point5 else NhaSpacing.space4,
                tint = checkColor,
            )
        }
    }
}

// A 2 dp dashed border, 4 dp dashes with 4 dp gaps, drawn inside the box as a CSS border is.
private fun Modifier.dashedBorder(
    color: Color,
    round: Boolean,
): Modifier =
    drawBehind {
        val width = NhaSpacing.space0Point5.toPx()
        val dash = NhaSpacing.space1.toPx()
        val stroke = Stroke(width = width, pathEffect = PathEffect.dashPathEffect(floatArrayOf(dash, dash)))
        if (round) {
            drawCircle(color = color, radius = size.minDimension / 2 - width / 2, style = stroke)
        } else {
            val corner = NhaRadius.xs.toPx() - width / 2
            drawRoundRect(
                color = color,
                topLeft = Offset(width / 2, width / 2),
                size = Size(size.width - width, size.height - width),
                cornerRadius = CornerRadius(corner, corner),
                style = stroke,
            )
        }
    }

/** Square and round checkboxes on and off, a dashed queued one, a disabled one and one without a label. */
@Composable
internal fun CheckboxSamples() {
    var milk by remember { mutableStateOf(true) }
    var bread by remember { mutableStateOf(false) }
    var eggs by remember { mutableStateOf(true) }
    var butter by remember { mutableStateOf(false) }
    var apples by remember { mutableStateOf(false) }
    Column {
        Checkbox(checked = milk, onCheckedChange = { milk = it }, label = stringResource(Res.string.mobile_catalogue_checkbox_milk))
        Checkbox(checked = bread, onCheckedChange = { bread = it }, label = stringResource(Res.string.mobile_catalogue_checkbox_bread))
        Checkbox(
            checked = eggs,
            onCheckedChange = { eggs = it },
            label = stringResource(Res.string.mobile_catalogue_checkbox_eggs),
            shape = CheckboxShape.Round,
        )
        Checkbox(
            checked = butter,
            onCheckedChange = { butter = it },
            label = stringResource(Res.string.mobile_catalogue_checkbox_butter),
            shape = CheckboxShape.Round,
            queued = true,
        )
        Checkbox(
            checked = true,
            onCheckedChange = {},
            label = stringResource(Res.string.mobile_catalogue_checkbox_done_by_jan),
            shape = CheckboxShape.Round,
            enabled = false,
        )
        Checkbox(
            checked = apples,
            onCheckedChange = { apples = it },
            label = stringResource(Res.string.mobile_catalogue_checkbox_unlabelled),
            shape = CheckboxShape.Round,
            showLabel = false,
        )
    }
}

@Preview
@Composable
private fun CheckboxPreview() {
    ComponentPreview { CheckboxSamples() }
}
