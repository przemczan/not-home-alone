package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import com.composeunstyled.RadioButton
import com.composeunstyled.Text
import com.composeunstyled.UnstyledRadioGroup
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_catalogue_segmented_control_all
import com.nothomealone.resources.mobile_catalogue_segmented_control_completed
import com.nothomealone.resources.mobile_catalogue_segmented_control_my
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.MinimumTouchTarget
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.stringResource

/**
 * A segmented control on Unstyled RadioGroup with our look: a full-width sunken bar of segments,
 * one per item of [options], labelled by [optionLabel]. The [selected] segment is a raised pill with
 * a semibold label; tapping another calls [onSelectedChange].
 *
 * The bar is a selectable group. Each segment is the full height of the bar, at least 48 dp, and one
 * node with the RadioButton role, its selected state, disabled and its label; the pill is drawn inside
 * it, 4 dp in from the bar's outer edge as the design's 1 dp border and 3 dp padding. Labels wrap and
 * the bar grows with the font scale. While not [enabled] it fades to the design's disabled opacity.
 *
 * On a [LocalDesignSurface] it has the new design's look: a borderless 56 dp bar in the grey fill, the selected
 * segment in ink, and the dock's own padding around it.
 */
@Composable
fun <T> SegmentedControl(
    options: List<T>,
    selected: T,
    onSelectedChange: (T) -> Unit,
    optionLabel: (T) -> String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    val look = if (LocalDesignSurface.current != null) newSegmentLook() else segmentLook()

    UnstyledRadioGroup(
        value = selected,
        onValueChange = onSelectedChange,
        modifier =
            modifier
                .fillMaxWidth()
                .then(look.around)
                .then(if (enabled) Modifier else Modifier.alpha(DisabledAlpha)),
    ) {
        SegmentRow(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = look.height)
                    .background(look.bar, look.barShape)
                    .border(NhaBorderWidth.borderWidth, look.barBorder, look.barShape)
                    .padding(horizontal = NhaSpacing.space1),
        ) {
            options.forEach { option ->
                key(option) {
                    val interactionSource = remember { MutableInteractionSource() }
                    val isSelected = option == selected
                    val shadows = if (isSelected && look.raised) NhaTheme.shadows.xs else emptyList()
                    RadioButton(
                        value = option,
                        enabled = enabled,
                        interactionSource = interactionSource,
                        modifier =
                            Modifier
                                .heightIn(min = look.height)
                                .semantics { this.selected = isSelected },
                    ) {
                        Box(
                            modifier =
                                Modifier
                                    .fillMaxSize()
                                    .padding(vertical = NhaSpacing.space1)
                                    .then(shadows.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(look.segmentShape, shadow) })
                                    .nhaFocusRing(interactionSource, look.segmentShape)
                                    .background(if (isSelected) look.selected else Color.Transparent, look.segmentShape)
                                    .padding(horizontal = NhaSpacing.space2, vertical = NhaSpacing.space1),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = optionLabel(option),
                                style = look.label,
                                fontWeight = if (isSelected) NhaFontWeight.weightSemibold else NhaFontWeight.weightMedium,
                                color = if (isSelected) look.selectedText else look.text,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                }
            }
        }
    }
}

private class SegmentLook(
    val height: Dp,
    val bar: Color,
    val barBorder: Color,
    val barShape: Shape,
    val segmentShape: Shape,
    val selected: Color,
    val selectedText: Color,
    val text: Color,
    val label: TextStyle,
    val raised: Boolean,
    val around: Modifier,
)

@Composable
private fun segmentLook(): SegmentLook {
    val colors = NhaTheme.colors
    return SegmentLook(
        height = MinimumTouchTarget,
        bar = colors.muted,
        barBorder = colors.border,
        barShape = RoundedCornerShape(NhaRadius.md),
        // The design's segment radius is 9 dp; NhaRadius.sm (8 dp) is the nearest token.
        segmentShape = RoundedCornerShape(NhaRadius.sm),
        selected = colors.popover,
        selectedText = colors.foreground,
        text = colors.mutedForeground,
        label = NhaTheme.typography.label,
        raised = true,
        around = Modifier,
    )
}

@Composable
private fun newSegmentLook(): SegmentLook {
    val colors = NhaTheme.colors
    return SegmentLook(
        height = NhaSpacing.space14,
        bar = DesignLook.fill,
        barBorder = Color.Transparent,
        barShape = RoundedCornerShape(NhaRadius.xl + NhaSpacing.space1),
        segmentShape = RoundedCornerShape(NhaRadius.xl),
        selected = colors.primary,
        selectedText = colors.primaryForeground,
        text = colors.foreground,
        label = DesignLook.status,
        raised = false,
        around = Modifier.padding(horizontal = DesignLook.sidePadding, vertical = NhaSpacing.space1),
    )
}

/**
 * Lays the segments out side by side at the height of the tallest. They share the width equally while
 * each label's longest word fits its share; otherwise a segment gets at least what its longest word
 * needs (at large font scales), so a label wraps between words rather than inside one.
 */
@Composable
private fun SegmentRow(
    modifier: Modifier,
    content: @Composable () -> Unit,
) {
    Layout(content = content, modifier = modifier) { measurables, constraints ->
        val gap = NhaSpacing.space0Point5.roundToPx()
        val available = (constraints.maxWidth - gap * (measurables.size - 1)).coerceAtLeast(0)
        val widths = segmentWidths(available, measurables.map { it.minIntrinsicWidth(constraints.maxHeight) })
        val height =
            measurables
                .mapIndexed { index, measurable -> measurable.maxIntrinsicHeight(widths[index]) }
                .fold(constraints.minHeight) { tallest, childHeight -> maxOf(tallest, childHeight) }
                .coerceAtMost(constraints.maxHeight)
        val placeables =
            measurables.mapIndexed { index, measurable -> measurable.measure(Constraints.fixed(widths[index], height)) }
        layout(constraints.maxWidth, height) {
            var x = 0
            placeables.forEach { placeable ->
                placeable.placeRelative(x, 0)
                x += placeable.width + gap
            }
        }
    }
}

/**
 * Equal shares of [available] while every segment's [minimumWidths] entry fits its share. Otherwise each
 * segment gets its minimum and the space left is split equally; minimums that don't fit together are
 * scaled down.
 */
private fun segmentWidths(
    available: Int,
    minimumWidths: List<Int>,
): List<Int> {
    if (minimumWidths.isEmpty()) return emptyList()
    val equalShare = available / minimumWidths.size
    if (minimumWidths.all { it <= equalShare }) return List(minimumWidths.size) { equalShare }
    val totalMinimum = minimumWidths.sum()
    val widths =
        if (totalMinimum <= available) {
            val extra = (available - totalMinimum) / minimumWidths.size
            minimumWidths.map { it + extra }
        } else {
            minimumWidths.map { it * available / totalMinimum }
        }
    // Integer division leaves a few pixels over; the last segment takes them so the bar stays flush.
    return widths.dropLast(1) + (available - widths.dropLast(1).sum())
}

private enum class SampleTaskView { My, All, Completed }

/** Tasks' My / All / Completed, interactive, and the same bar disabled. */
@Composable
internal fun SegmentedControlSamples() {
    var view by remember { mutableStateOf(SampleTaskView.My) }
    val labels =
        mapOf(
            SampleTaskView.My to stringResource(Res.string.mobile_catalogue_segmented_control_my),
            SampleTaskView.All to stringResource(Res.string.mobile_catalogue_segmented_control_all),
            SampleTaskView.Completed to stringResource(Res.string.mobile_catalogue_segmented_control_completed),
        )
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
        SegmentedControl(
            options = SampleTaskView.entries,
            selected = view,
            onSelectedChange = { view = it },
            optionLabel = { labels.getValue(it) },
        )
        SegmentedControl(
            options = SampleTaskView.entries,
            selected = SampleTaskView.All,
            onSelectedChange = {},
            optionLabel = { labels.getValue(it) },
            enabled = false,
        )
    }
}

@Preview
@Composable
private fun SegmentedControlPreview() {
    ComponentPreview { SegmentedControlSamples() }
}
