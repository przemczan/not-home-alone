package com.nothomealone.states

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaColors
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource

/** The tint of a [NoticeBanner]. */
enum class NoticeTone {
    /** Something stale or failing, such as a failed refresh (design 11.8). */
    Warning,

    /** Something worth knowing, such as a newer app (design 12.3). */
    Info,
}

/**
 * A banner the width of the screen under a top bar, as the offline banner is drawn: the [icon], the [text]
 * and the [actions] at its end, such as a ghost "Try again", on the [tone]'s tint with a hairline below.
 * TalkBack announces it when it appears.
 */
@Composable
fun NoticeBanner(
    icon: DrawableResource,
    text: String,
    tone: NoticeTone,
    modifier: Modifier = Modifier,
    actions: @Composable RowScope.() -> Unit = {},
) {
    val (background, foreground, hairline) = toneColors(tone, NhaTheme.colors)
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .semantics { liveRegion = LiveRegionMode.Polite }
                .heightIn(min = NhaSpacing.space12)
                .background(background)
                .drawBehind {
                    val y = size.height - NhaBorderWidth.borderWidth.toPx() / 2
                    drawLine(hairline, Offset(0f, y), Offset(size.width, y), NhaBorderWidth.borderWidth.toPx())
                }.padding(start = NhaSpacing.space4, end = NhaSpacing.space1, top = NhaSpacing.space1, bottom = NhaSpacing.space1),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon = icon, contentDescription = null, size = NhaSpacing.space5, tint = foreground)
        Text(
            text = text,
            style = NhaTheme.typography.caption,
            color = foreground,
            modifier = Modifier.weight(1f).padding(vertical = NhaSpacing.space1Point5),
        )
        actions()
    }
}

private fun toneColors(
    tone: NoticeTone,
    colors: NhaColors,
): Triple<Color, Color, Color> =
    when (tone) {
        NoticeTone.Warning -> Triple(colors.warningSubtle, colors.warningForeground, colors.warningBorder)
        NoticeTone.Info -> Triple(colors.infoSubtle, colors.infoForeground, colors.infoBorder)
    }
