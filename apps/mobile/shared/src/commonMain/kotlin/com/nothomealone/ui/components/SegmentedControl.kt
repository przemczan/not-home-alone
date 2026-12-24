package com.nothomealone.ui.components

import androidx.compose.foundation.background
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Constraints
import com.composeunstyled.RadioButton
import com.composeunstyled.Text
import com.composeunstyled.UnstyledRadioGroup
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_catalogue_segmented_control_all
import com.nothomealone.resources.mobile_catalogue_segmented_control_completed
import com.nothomealone.resources.mobile_catalogue_segmented_control_my
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.stringResource

/**
 * A segmented control on Unstyled RadioGroup with our look: a full-width 56 dp bar in the grey fill,
 * one per item of [options], labelled by [optionLabel]. The [selected] segment is a pill in ink with
 * a semibold label; tapping another calls [onSelectedChange].
 *
 * The bar is a selectable group. Each segment is the full height of the bar, at least 56 dp, and one
 * node with the RadioButton role, its selected state, disabled and its label; the pill is drawn inside
 * it, 4 dp in from the bar's edge. Labels wrap and the bar grows with the font scale. While not [enabled] it fades to the design's disabled opacity.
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
    val colors = NhaTheme.colors
    val barShape = RoundedCornerShape(NhaRadius.xl + NhaSpacing.space1)
    val segmentShape = RoundedCornerShape(NhaRadius.xl)

    UnstyledRadioGroup(
        value = selected,
        onValueChange = onSelectedChange,
        modifier =
            modifier
                .fillMaxWidth()
                .padding(horizontal = DesignLook.sidePadding, vertical = NhaSpacing.space1)
                .then(if (enabled) Modifier else Modifier.alpha(DisabledAlpha)),
    ) {
        SegmentRow(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = NhaSpacing.space14)
                    .background(DesignLook.fill, barShape)
                    .padding(horizontal = NhaSpacing.space1),
        ) {
            options.forEach { option ->
                key(option) {
                    val interactionSource = remember { MutableInteractionSource() }
                    val isSelected = option == selected
                    RadioButton(
                        value = option,
                        enabled = enabled,
                        interactionSource = interactionSource,
                        modifier =
                            Modifier
                                .heightIn(min = NhaSpacing.space14)
                                .semantics { this.selected = isSelected },
                    ) {
                        Box(
                            modifier =
                                Modifier
                                    .fillMaxSize()
                                    .padding(vertical = NhaSpacing.space1)
                                    .nhaFocusRing(interactionSource, segmentShape)
                                    .background(if (isSelected) colors.primary else Color.Transparent, segmentShape)
                                    .padding(horizontal = NhaSpacing.space2, vertical = NhaSpacing.space1),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = optionLabel(option),
                                style = DesignLook.status,
                                fontWeight = if (isSelected) NhaFontWeight.weightSemibold else NhaFontWeight.weightMedium,
                                color = if (isSelected) colors.primaryForeground else colors.foreground,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                }
            }
        }
    }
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
