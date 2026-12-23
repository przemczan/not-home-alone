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
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource

/**
 * A banner the width of the screen under a top bar, as the offline banner is drawn: the [icon], the [text]
 * and the [actions] at its end, such as a ghost "Try again", on the warning tint with a hairline below.
 * TalkBack announces it when it appears.
 */
@Composable
fun NoticeBanner(
    icon: DrawableResource,
    text: String,
    modifier: Modifier = Modifier,
    actions: @Composable RowScope.() -> Unit = {},
) {
    val colors = NhaTheme.colors
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .semantics { liveRegion = LiveRegionMode.Polite }
                .heightIn(min = NhaSpacing.space12)
                .background(colors.warningSubtle)
                .drawBehind {
                    val y = size.height - NhaBorderWidth.borderWidth.toPx() / 2
                    drawLine(colors.warningBorder, Offset(0f, y), Offset(size.width, y), NhaBorderWidth.borderWidth.toPx())
                }.padding(start = NhaSpacing.space4, end = NhaSpacing.space1, top = NhaSpacing.space1, bottom = NhaSpacing.space1),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon = icon, contentDescription = null, size = NhaSpacing.space5, tint = colors.warningForeground)
        Text(
            text = text,
            style = NhaTheme.typography.caption,
            color = colors.warningForeground,
            modifier = Modifier.weight(1f).padding(vertical = NhaSpacing.space1Point5),
        )
        actions()
    }
}
