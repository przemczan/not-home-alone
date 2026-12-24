package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_outside_event_unnamed
import com.nothomealone.resources.ic_rss
import com.nothomealone.ui.theme.NhaMemberColor
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/*
 * How what comes from outside the family looks (docs/mobile-app/ui-guidelines.md, section 8): filled belongs to a
 * person, outlined comes from outside.
 */

/** The line around what comes from outside. */
internal val OutsideOutlineWidth = 1.5.dp

private const val MARK_CORNER = 0.3f
private const val MARK_ICON = 0.5f

/**
 * An outside calendar's mark, where a member's face would be: a square outlined in its [colour]. Decorative, as its
 * name stands beside it.
 */
@Composable
fun OutsideMark(
    colour: NhaMemberColor,
    modifier: Modifier = Modifier,
    size: Dp = NhaSpacing.space10 + NhaSpacing.space1,
) {
    Box(
        modifier = modifier.size(size).border(OutsideOutlineWidth, colour.color, RoundedCornerShape(size * MARK_CORNER)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(Res.drawable.ic_rss, contentDescription = null, size = size * MARK_ICON, tint = colour.foreground)
    }
}

/**
 * The mark's icon before a line of small text that names an outside calendar; it grows with the text, and screen
 * readers say what it means.
 */
@Composable
fun OutsideNameIcon(
    colour: NhaMemberColor,
    modifier: Modifier = Modifier,
) {
    Icon(
        icon = Res.drawable.ic_rss,
        contentDescription = stringResource(Res.string.calendar_outside_event_unnamed),
        modifier = modifier,
        size = with(LocalDensity.current) { NAME_ICON.toDp() },
        tint = colour.color,
    )
}

private val NAME_ICON = 14.sp

/** A block outlined in an outside calendar's [colour] on the page's own background, so what is behind doesn't show through. */
@Composable
fun Modifier.outsideOutline(
    colour: Color,
    radius: Dp,
): Modifier {
    val shape = RoundedCornerShape(radius)
    return background(NhaTheme.colors.page, shape).border(OutsideOutlineWidth, colour, shape)
}
