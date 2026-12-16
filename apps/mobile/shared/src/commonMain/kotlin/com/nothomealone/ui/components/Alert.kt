package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_circle_check
import com.nothomealone.resources.ic_info
import com.nothomealone.resources.ic_triangle_alert
import com.nothomealone.resources.mobile_catalogue_alert_danger
import com.nothomealone.resources.mobile_catalogue_alert_info
import com.nothomealone.resources.mobile_catalogue_alert_success
import com.nothomealone.resources.mobile_catalogue_alert_try_again
import com.nothomealone.resources.mobile_catalogue_alert_warning_text
import com.nothomealone.resources.mobile_catalogue_alert_warning_title
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaColors
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** The status colour and icon of an [Alert], as on the web. */
enum class AlertVariant {
    /** Something worth knowing. */
    Info,

    /** Something went through. */
    Success,

    /** Something needs attention, such as notifications turned off. */
    Warning,

    /** Something failed where it happened, such as a save. */
    Danger,
}

/**
 * A message in the flow of a screen, on Foundation: the [variant]'s icon, or [icon] in its place, an
 * optional 16 sp semibold [title] and the 14 sp [text], on the variant's tint with its border, an optional
 * [action] at the end, such as a ghost Button, and an optional [footer] under the text, such as the
 * secondary Button of design 5.2's alert. Screen readers read the title and text as one item. A Warning or Danger
 * alert is a polite live region, so TalkBack announces it when it appears without cutting off speech.
 */
@Composable
fun Alert(
    text: String,
    modifier: Modifier = Modifier,
    variant: AlertVariant = AlertVariant.Info,
    title: String? = null,
    icon: DrawableResource? = null,
    action: (@Composable () -> Unit)? = null,
    footer: (@Composable () -> Unit)? = null,
) {
    val look = alertLook(variant, NhaTheme.colors)
    val shape = RoundedCornerShape(NhaRadius.md)
    val announced = variant == AlertVariant.Warning || variant == AlertVariant.Danger
    Row(
        modifier =
            modifier
                .semantics(mergeDescendants = true) { if (announced) liveRegion = LiveRegionMode.Polite }
                .background(look.background, shape)
                .border(NhaBorderWidth.borderWidth, look.border, shape)
                .padding(horizontal = NhaSpacing.space3Point5, vertical = NhaSpacing.space3),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.Top,
    ) {
        Icon(icon = icon ?: look.icon, contentDescription = null, size = NhaSpacing.space5, tint = look.content)
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
            if (title != null) {
                Text(text = title, style = NhaTheme.typography.cardTitle, color = look.content)
            }
            Text(text = text, style = NhaTheme.typography.bodySm, color = look.content)
            if (footer != null) {
                Box(modifier = Modifier.padding(top = NhaSpacing.space2Point5)) { footer() }
            }
        }
        if (action != null) {
            Box(modifier = Modifier.align(Alignment.CenterVertically)) { action() }
        }
    }
}

private data class AlertLook(
    val icon: DrawableResource,
    val background: Color,
    val content: Color,
    val border: Color,
)

private fun alertLook(
    variant: AlertVariant,
    colors: NhaColors,
): AlertLook =
    when (variant) {
        AlertVariant.Info -> {
            AlertLook(Res.drawable.ic_info, colors.infoSubtle, colors.infoForeground, colors.infoBorder)
        }

        AlertVariant.Success -> {
            AlertLook(Res.drawable.ic_circle_check, colors.successSubtle, colors.successForeground, colors.successBorder)
        }

        AlertVariant.Warning -> {
            AlertLook(Res.drawable.ic_triangle_alert, colors.warningSubtle, colors.warningForeground, colors.warningBorder)
        }

        AlertVariant.Danger -> {
            AlertLook(Res.drawable.ic_circle_alert, colors.destructiveSubtle, colors.destructiveText, colors.destructiveBorder)
        }
    }

/** Every [AlertVariant], the warning with a title as on the design's component board, the danger with an action. */
@Composable
internal fun AlertSamples() {
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
        Alert(text = stringResource(Res.string.mobile_catalogue_alert_info), modifier = Modifier.fillMaxWidth())
        Alert(
            text = stringResource(Res.string.mobile_catalogue_alert_success),
            variant = AlertVariant.Success,
            modifier = Modifier.fillMaxWidth(),
        )
        Alert(
            text = stringResource(Res.string.mobile_catalogue_alert_warning_text),
            title = stringResource(Res.string.mobile_catalogue_alert_warning_title),
            variant = AlertVariant.Warning,
            modifier = Modifier.fillMaxWidth(),
        )
        Alert(
            text = stringResource(Res.string.mobile_catalogue_alert_danger),
            variant = AlertVariant.Danger,
            action = {
                Button(text = stringResource(Res.string.mobile_catalogue_alert_try_again), onClick = {}, variant = ButtonVariant.Ghost)
            },
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Preview
@Composable
private fun AlertPreview() {
    ComponentPreview { AlertSamples() }
}
