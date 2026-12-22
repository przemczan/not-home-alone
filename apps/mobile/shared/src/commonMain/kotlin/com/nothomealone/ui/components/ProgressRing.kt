package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.mobile_components_count_over_max
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

private const val FULL_TURN = 360f

/** Twelve o'clock, where the ring starts. */
private const val TOP_ANGLE = -90f

/** The highest number that fits in the ring. */
private const val MAX_LEFT = 99

/**
 * How far something with parts is, in a row's lead slot: how many are [left] in a ring filled by the share
 * that is [done], and a tick once none is left. Screen readers skip it, so the words beside it must say the same.
 */
@Composable
fun ProgressRing(
    left: Int,
    done: Int,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val track = DesignLook.fill
    val all = left + done
    Box(
        modifier =
            modifier
                .clearAndSetSemantics {}
                .size(NhaSpacing.controlMd)
                .drawBehind {
                    val stroke = Stroke(NhaSpacing.space1.toPx(), cap = StrokeCap.Round)
                    val topLeft = Offset(stroke.width / 2, stroke.width / 2)
                    val arcSize = Size(size.width - stroke.width, size.height - stroke.width)
                    drawArc(track, TOP_ANGLE, FULL_TURN, useCenter = false, topLeft = topLeft, size = arcSize, style = stroke)
                    if (done > 0) {
                        val sweep = FULL_TURN * done / all
                        drawArc(colors.primary, TOP_ANGLE, sweep, useCenter = false, topLeft = topLeft, size = arcSize, style = stroke)
                    }
                },
        contentAlignment = Alignment.Center,
    ) {
        if (left == 0 && done > 0) {
            Icon(icon = Res.drawable.ic_check, contentDescription = null, size = NhaSpacing.space4Point5, tint = colors.foreground)
        } else {
            // The ring keeps its size at large text, as an avatar's initials do.
            val textSize = with(LocalDensity.current) { NhaSpacing.space3Point5.toSp() }
            Text(
                text = if (left > MAX_LEFT) stringResource(Res.string.mobile_components_count_over_max, MAX_LEFT.toString()) else "$left",
                style = NhaTheme.typography.label.copy(fontSize = textSize, fontFeatureSettings = "tnum"),
                fontWeight = NhaFontWeight.weightSemibold,
                color = colors.foreground,
                softWrap = false,
            )
        }
    }
}
