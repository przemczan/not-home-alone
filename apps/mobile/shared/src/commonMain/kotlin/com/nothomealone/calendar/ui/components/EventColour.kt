package com.nothomealone.calendar.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.unit.Dp
import com.nothomealone.ui.theme.NhaMemberColor
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor

/** An item's colours: its member's, or the neutral tone when it has none. */
@Composable
fun eventColour(colour: String?): NhaMemberColor =
    if (colour == null) {
        NhaMemberColor(color = NhaTheme.colors.borderStrong, subtle = NhaTheme.colors.muted, foreground = NhaTheme.colors.foreground)
    } else {
        memberColor(colour)
    }

/** The tinted fill of a block on the hours with its member's [bar]: down its left edge, or along its top ([onTop]). */
internal fun Modifier.eventTint(
    colour: NhaMemberColor,
    bar: Dp,
    radius: Dp,
    onTop: Boolean = false,
): Modifier =
    clip(RoundedCornerShape(radius))
        .background(colour.subtle)
        .drawBehind {
            drawRect(colour.color, size = if (onTop) Size(size.width, bar.toPx()) else Size(bar.toPx(), size.height))
        }
