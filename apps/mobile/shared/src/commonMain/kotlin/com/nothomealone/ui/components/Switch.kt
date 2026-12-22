package com.nothomealone.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.TweenSpec
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.SwitchScope
import com.composeunstyled.Text
import com.composeunstyled.Thumb
import com.composeunstyled.Track
import com.composeunstyled.UnstyledSwitch
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_catalogue_switch_dark_theme
import com.nothomealone.resources.mobile_catalogue_switch_location
import com.nothomealone.resources.mobile_catalogue_switch_mobile_data
import com.nothomealone.resources.mobile_catalogue_switch_notifications
import com.nothomealone.resources.mobile_catalogue_switch_quiet_hours
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.MinimumTouchTarget
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.minimumTouchTarget
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.stringResource

/** The design's opacity of a disabled control and its label (`.sw.off-d`, `opacity: .45`). */
internal val DisabledAlpha: Float = 0.45f

/**
 * An on/off switch on Unstyled ToggleSwitch (`UnstyledSwitch`): a 52 × 32 dp track whose thumb grows
 * and slides to the end when [checked], in the indicator colour.
 *
 * With [showLabel] the [label] (body text) sits at the start of a full-width row at least 48 dp high,
 * and the whole row is the switch: one node with the Switch role, its on/off state, disabled and the
 * label. With `showLabel = false`, for a [ListRow]'s trailing slot, only the track shows, in a
 * 48 × 48 dp target, and the [label] is its content description. While not [enabled] it fades to the
 * design's disabled opacity and screen readers announce it as disabled.
 */
@Composable
fun Switch(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    showLabel: Boolean = true,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val faded = if (enabled) Modifier else Modifier.alpha(DisabledAlpha)

    UnstyledSwitch(
        checked = checked,
        onCheckedChange = onCheckedChange,
        enabled = enabled,
        interactionSource = interactionSource,
        accessibilityLabel = if (showLabel) null else label,
        modifier = if (showLabel) modifier.fillMaxWidth().then(faded) else modifier.then(faded),
    ) {
        if (showLabel) {
            Row(
                modifier = Modifier.fillMaxWidth().heightIn(min = MinimumTouchTarget),
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = label,
                    style = NhaTheme.typography.body,
                    color = NhaTheme.colors.foreground,
                    modifier = Modifier.weight(1f),
                )
                SwitchTrack(interactionSource)
            }
        } else {
            Box(modifier = Modifier.minimumTouchTarget(), contentAlignment = Alignment.Center) {
                SwitchTrack(interactionSource)
            }
        }
    }
}

// The track keeps a 2 dp inset inside its 2 dp border; the thumb's 24 dp slot slides across it and
// centres the thumb, 16 dp while off (6 dp from the border, as the design) and 24 dp while on.
@Composable
internal fun SwitchScope.SwitchTrack(interactionSource: MutableInteractionSource) {
    val colors = NhaTheme.colors
    // In the new design orange never means "on" (docs/mobile-app/ui-guidelines.md, section 8).
    val newDesign = LocalDesignSurface.current != null
    val onColor = if (newDesign) colors.primary else colors.indicator
    val onThumbColor = if (newDesign) colors.primaryForeground else colors.brandForeground
    val trackColor by animateColorAsState(if (checked) onColor else colors.card, switchMotion())
    val borderColor by animateColorAsState(if (checked) onColor else colors.input, switchMotion())
    val thumbColor by animateColorAsState(if (checked) onThumbColor else colors.input, switchMotion())
    val thumbSize by animateDpAsState(if (checked) NhaSpacing.space6 else NhaSpacing.space4, switchMotion())

    Track(
        modifier =
            Modifier
                .size(width = NhaSpacing.space13, height = NhaSpacing.space8)
                .nhaFocusRing(interactionSource, CircleShape)
                .background(trackColor, CircleShape)
                .border(NhaSpacing.space0Point5, borderColor, CircleShape)
                .padding(NhaSpacing.space1),
    ) {
        Thumb(animationSpec = switchMotion()) {
            Box(modifier = Modifier.size(NhaSpacing.space6), contentAlignment = Alignment.Center) {
                Box(modifier = Modifier.size(thumbSize).background(thumbColor, CircleShape))
            }
        }
    }
}

private fun <T> switchMotion(): TweenSpec<T> = tween(NhaDuration.durationFast, easing = NhaEasing.easeOut)

/** Switches on and off, disabled on and off, and one without a visible label, as on the design's board. */
@Composable
internal fun SwitchSamples() {
    var notifications by remember { mutableStateOf(true) }
    var quietHours by remember { mutableStateOf(false) }
    var darkTheme by remember { mutableStateOf(false) }
    Column {
        Switch(
            checked = notifications,
            onCheckedChange = { notifications = it },
            label = stringResource(Res.string.mobile_catalogue_switch_notifications),
        )
        Switch(
            checked = quietHours,
            onCheckedChange = { quietHours = it },
            label = stringResource(Res.string.mobile_catalogue_switch_quiet_hours),
        )
        Switch(
            checked = true,
            onCheckedChange = {},
            label = stringResource(Res.string.mobile_catalogue_switch_mobile_data),
            enabled = false,
        )
        Switch(
            checked = false,
            onCheckedChange = {},
            label = stringResource(Res.string.mobile_catalogue_switch_location),
            enabled = false,
        )
        Card {
            ListRow(
                title = stringResource(Res.string.mobile_catalogue_switch_dark_theme),
                trailing = {
                    Switch(
                        checked = darkTheme,
                        onCheckedChange = { darkTheme = it },
                        label = stringResource(Res.string.mobile_catalogue_switch_dark_theme),
                        showLabel = false,
                    )
                },
            )
        }
    }
}

@Preview
@Composable
private fun SwitchPreview() {
    ComponentPreview { SwitchSamples() }
}
