package com.nothomealone.ui.components

import androidx.compose.animation.core.TweenSpec
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.RadioButton
import com.composeunstyled.RadioButtonScope
import com.composeunstyled.SelectedIndicator
import com.composeunstyled.Text
import com.composeunstyled.UnstyledRadioGroup
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_catalogue_radio_at_time
import com.nothomealone.resources.mobile_catalogue_radio_daily
import com.nothomealone.resources.mobile_catalogue_radio_day_before
import com.nothomealone.resources.mobile_catalogue_radio_never
import com.nothomealone.resources.mobile_catalogue_radio_remind_me
import com.nothomealone.resources.mobile_catalogue_radio_repeat
import com.nothomealone.resources.mobile_catalogue_radio_weekly
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.MinimumTouchTarget
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.stringResource

/**
 * A group of radio buttons on Unstyled RadioGroup: one full-width row per item of [options], at least
 * 48 dp high, with a 24 dp circle and the item's [optionLabel] (body text) after it. The circle of the
 * item equal to [value] has an indicator border and dot; tapping another item calls [onValueChange].
 *
 * The group is a selectable group, named by [contentDescription] when given, and the arrow keys move
 * between items. Each row is one node with the RadioButton role, its selected state, disabled and its
 * label. While not [enabled] the group fades to the design's disabled opacity.
 */
@Composable
fun <T> RadioGroup(
    value: T,
    onValueChange: (T) -> Unit,
    options: List<T>,
    optionLabel: (T) -> String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    contentDescription: String? = null,
) {
    UnstyledRadioGroup(
        value = value,
        onValueChange = onValueChange,
        accessibilityLabel = contentDescription,
        modifier = if (enabled) modifier else modifier.alpha(DisabledAlpha),
    ) {
        Column {
            options.forEach { option ->
                key(option) {
                    val interactionSource = remember { MutableInteractionSource() }
                    val isSelected = option == value
                    RadioButton(
                        value = option,
                        enabled = enabled,
                        interactionSource = interactionSource,
                        // Unstyled exposes the item as a toggleable radio; selected is what screen readers
                        // and tests read for a radio button.
                        modifier = Modifier.fillMaxWidth().semantics { selected = isSelected },
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth().heightIn(min = MinimumTouchTarget),
                            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            RadioCircle(isSelected, interactionSource)
                            Text(text = optionLabel(option), style = NhaTheme.typography.body, color = NhaTheme.colors.foreground)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun RadioButtonScope.RadioCircle(
    selected: Boolean,
    interactionSource: MutableInteractionSource,
) {
    val colors = NhaTheme.colors
    Box(
        modifier =
            Modifier
                .size(NhaSpacing.space6)
                .nhaFocusRing(interactionSource, CircleShape)
                .background(colors.card, CircleShape)
                .border(NhaSpacing.space0Point5, if (selected) colors.indicator else colors.input, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        SelectedIndicator(
            enter = fadeIn(dotEnter()) + scaleIn(dotEnter()),
            exit = fadeOut(dotExit()) + scaleOut(dotExit()),
        ) {
            Box(modifier = Modifier.size(NhaSpacing.space2Point5).background(colors.indicator, CircleShape))
        }
    }
}

private fun dotEnter(): TweenSpec<Float> = tween(NhaDuration.durationFast, easing = NhaEasing.easeOut)

private fun dotExit(): TweenSpec<Float> = tween(NhaDuration.durationExit, easing = NhaEasing.easeIn)

private enum class SampleRepeat { Never, Daily, Weekly }

private enum class SampleReminder { AtTime, DayBefore }

/** A group to choose from, and a disabled group, as on the design's component board. */
@Composable
internal fun RadioSamples() {
    var repeat by remember { mutableStateOf(SampleRepeat.Weekly) }
    val repeatLabels =
        mapOf(
            SampleRepeat.Never to stringResource(Res.string.mobile_catalogue_radio_never),
            SampleRepeat.Daily to stringResource(Res.string.mobile_catalogue_radio_daily),
            SampleRepeat.Weekly to stringResource(Res.string.mobile_catalogue_radio_weekly),
        )
    val reminderLabels =
        mapOf(
            SampleReminder.AtTime to stringResource(Res.string.mobile_catalogue_radio_at_time),
            SampleReminder.DayBefore to stringResource(Res.string.mobile_catalogue_radio_day_before),
        )
    Column {
        RadioGroup(
            value = repeat,
            onValueChange = { repeat = it },
            options = SampleRepeat.entries,
            optionLabel = { repeatLabels.getValue(it) },
            contentDescription = stringResource(Res.string.mobile_catalogue_radio_repeat),
        )
        RadioGroup(
            value = SampleReminder.DayBefore,
            onValueChange = {},
            options = SampleReminder.entries,
            optionLabel = { reminderLabels.getValue(it) },
            enabled = false,
            contentDescription = stringResource(Res.string.mobile_catalogue_radio_remind_me),
        )
    }
}

@Preview
@Composable
private fun RadioPreview() {
    ComponentPreview { RadioSamples() }
}
