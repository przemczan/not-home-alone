package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.unit.LayoutDirection
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/** How a [TimelineRow]'s dot stands out from the others. */
enum class TimelineDot {
    /** Something that happened. */
    Past,

    /** What is going on now. */
    Now,

    /** A time nothing is known of. */
    Unknown,
}

/**
 * One step of a day, on the line that joins its dot to the steps before and after: what happened, more on it in
 * [supporting], and when in [value]. The line starts at the [first] row and ends at the [last].
 */
@Composable
fun TimelineRow(
    title: String,
    value: String,
    first: Boolean,
    last: Boolean,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    dot: TimelineDot = TimelineDot.Past,
) {
    val colors = NhaTheme.colors
    val line = colors.border
    val side = DesignLook.sidePadding
    ScreenRow(
        title = title,
        supporting = supporting,
        value = value,
        lead = {
            Box(
                modifier =
                    Modifier.size(NhaSpacing.space3Point5).then(
                        when (dot) {
                            TimelineDot.Past -> Modifier.border(NhaSpacing.space0Point5, colors.foreground, CircleShape)
                            TimelineDot.Now -> Modifier.background(colors.indicator, CircleShape)
                            TimelineDot.Unknown -> Modifier.border(NhaSpacing.space0Point5, colors.input, CircleShape)
                        },
                    ),
            )
        },
        modifier =
            modifier.drawBehind {
                val fromSide = (side + NhaSpacing.controlMd / 2).toPx()
                val x = if (layoutDirection == LayoutDirection.Ltr) fromSide else size.width - fromSide
                val clear = NhaSpacing.space3.toPx()
                val width = NhaSpacing.space0Point5.toPx()
                val middle = size.height / 2
                if (!first) drawLine(line, Offset(x, 0f), Offset(x, middle - clear), width)
                if (!last) drawLine(line, Offset(x, middle + clear), Offset(x, size.height), width)
            },
    )
}
