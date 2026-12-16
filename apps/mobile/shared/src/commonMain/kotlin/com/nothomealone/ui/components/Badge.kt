package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.mobile_catalogue_avatar_jan
import com.nothomealone.resources.mobile_catalogue_badge_approved
import com.nothomealone.resources.mobile_catalogue_badge_in_four_days
import com.nothomealone.resources.mobile_catalogue_badge_overdue
import com.nothomealone.resources.mobile_catalogue_badge_shared
import com.nothomealone.resources.mobile_catalogue_badge_this_device
import com.nothomealone.resources.mobile_catalogue_badge_waiting
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaColors
import com.nothomealone.ui.theme.NhaMemberColor
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** The status colour of a [Badge], as on the web. Never rely on colour alone: the text says it all. */
enum class BadgeTone {
    /** Inactive, draft, or a plain label. */
    Neutral,

    /** Brand or new. */
    Accent,

    /** Active or done. */
    Success,

    /** Pending or waiting. */
    Warning,

    /** Failed, blocked or overdue. */
    Danger,

    /** Informational. */
    Info,
}

/**
 * A compact status or label chip on Foundation: at least 24 dp high, a 14 sp medium label with an
 * optional 14 dp [icon] before it, on the [tone]'s tint. A [member] colour overrides the tone with
 * that member's tint and text tone, for a badge that names a member.
 */
@Composable
fun Badge(
    text: String,
    modifier: Modifier = Modifier,
    tone: BadgeTone = BadgeTone.Neutral,
    icon: DrawableResource? = null,
    member: NhaMemberColor? = null,
) {
    val look = if (member != null) BadgeLook(member.subtle, member.foreground, Color.Transparent) else badgeLook(tone, NhaTheme.colors)
    val shape = RoundedCornerShape(NhaRadius.xs)
    Row(
        modifier =
            modifier
                .heightIn(min = NhaSpacing.space6)
                .background(look.background, shape)
                .border(NhaBorderWidth.borderWidth, look.border, shape)
                .padding(horizontal = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(icon = icon, contentDescription = null, size = NhaSpacing.space3Point5, tint = look.content)
        }
        Text(text = text, style = NhaTheme.typography.label, color = look.content)
    }
}

private data class BadgeLook(
    val background: Color,
    val content: Color,
    val border: Color,
)

private fun badgeLook(
    tone: BadgeTone,
    colors: NhaColors,
): BadgeLook =
    when (tone) {
        BadgeTone.Neutral -> BadgeLook(colors.neutralSubtle, colors.neutralForeground, colors.neutralBorder)
        BadgeTone.Accent -> BadgeLook(colors.brandSubtle, colors.brandSubtleForeground, Color.Transparent)
        BadgeTone.Success -> BadgeLook(colors.successSubtle, colors.successForeground, colors.successBorder)
        BadgeTone.Warning -> BadgeLook(colors.warningSubtle, colors.warningForeground, colors.warningBorder)
        BadgeTone.Danger -> BadgeLook(colors.destructiveSubtle, colors.destructiveText, colors.destructiveBorder)
        BadgeTone.Info -> BadgeLook(colors.infoSubtle, colors.infoForeground, colors.infoBorder)
    }

/** Every [BadgeTone], one with an icon, and a member badge, as on the design's component board. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun BadgeSamples() {
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        Badge(text = stringResource(Res.string.mobile_catalogue_badge_shared))
        Badge(text = stringResource(Res.string.mobile_catalogue_badge_in_four_days), tone = BadgeTone.Accent)
        Badge(text = stringResource(Res.string.mobile_catalogue_badge_approved), tone = BadgeTone.Success, icon = Res.drawable.ic_check)
        Badge(text = stringResource(Res.string.mobile_catalogue_badge_waiting), tone = BadgeTone.Warning)
        Badge(text = stringResource(Res.string.mobile_catalogue_badge_overdue), tone = BadgeTone.Danger)
        Badge(text = stringResource(Res.string.mobile_catalogue_badge_this_device), tone = BadgeTone.Info)
        Badge(text = stringResource(Res.string.mobile_catalogue_avatar_jan), member = NhaTheme.colors.members.green)
    }
}

@Preview
@Composable
private fun BadgePreview() {
    ComponentPreview { BadgeSamples() }
}
