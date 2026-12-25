package com.nothomealone.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.composeunstyled.UnstyledProgress
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_components_progress_loading
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/** The size of a [Spinner], as on the web. */
enum class SpinnerSize(
    internal val diameter: Dp,
    internal val stroke: Dp,
) {
    /** 20 dp, an icon's size: in a banner, in place of its icon. */
    Small(NhaSpacing.space5, NhaSpacing.space0Point5),

    /** 24 dp: inside a button or the pull-to-refresh handle. Its ring is the CSS's 3px border; no spacing token is 3 dp. */
    Default(NhaSpacing.space6, 3.dp),

    /** 40 dp. */
    Large(NhaSpacing.space10, NhaSpacing.space1),
}

/** One turn of the spinner, the CSS's 0.9 s; no motion token is a loop. */
private const val SPIN_MILLIS = 900

/**
 * Something is loading, for as long as it takes, on Unstyled Progress: a ring in the track colour with
 * an Ember arc that turns once every 0.9 s. Use it inside a button, the pull-to-refresh handle
 * (docs/mobile-app/decisions/0017) or the banner while offline changes are sent; a screen, a panel or a
 * section that loads has it from [ScreenLoading] or [PartLoading], which wait a moment first. It stands still under reduced motion, its arc still showing. Screen readers
 * announce it as busy with [contentDescription]; pass null where the control around it already says so.
 */
@Composable
fun Spinner(
    modifier: Modifier = Modifier,
    size: SpinnerSize = SpinnerSize.Default,
    contentDescription: String? = stringResource(Res.string.mobile_components_progress_loading),
) {
    val colors = NhaTheme.colors
    // Read only while drawing, so the turning ring redraws each frame without recomposing.
    val rotation =
        if (NhaTheme.reducedMotion) {
            null
        } else {
            rememberInfiniteTransition()
                .animateFloat(
                    initialValue = 0f,
                    targetValue = FULL_TURN,
                    animationSpec = infiniteRepeatable(tween(SPIN_MILLIS, easing = LinearEasing), RepeatMode.Restart),
                )
        }
    UnstyledProgress(
        modifier =
            modifier
                .size(size.diameter)
                .then(if (contentDescription != null) Modifier.semantics { this.contentDescription = contentDescription } else Modifier),
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            drawSpinnerRing(
                stroke = size.stroke.toPx(),
                track = colors.secondary,
                arc = colors.brand,
                startAngle = ARC_START + (rotation?.value ?: 0f),
                sweepAngle = QUARTER_TURN,
            )
        }
    }
}

private const val FULL_TURN = 360f
private const val QUARTER_TURN = 90f

/** Where the arc starts at rest: the top quarter, as the CSS's border-top. */
internal const val ARC_START = -135f

/** The spinner's ring and its arc, shared with the pull-to-refresh handle, which fills the arc as it is pulled. */
internal fun DrawScope.drawSpinnerRing(
    stroke: Float,
    track: Color,
    arc: Color,
    startAngle: Float,
    sweepAngle: Float,
) {
    val inset = stroke / 2
    val diameter = size.minDimension - stroke
    val topLeft = Offset(inset, inset)
    val arcSize = Size(diameter, diameter)
    drawArc(track, 0f, FULL_TURN, useCenter = false, topLeft = topLeft, size = arcSize, style = Stroke(stroke))
    drawArc(arc, startAngle, sweepAngle, useCenter = false, topLeft = topLeft, size = arcSize, style = Stroke(stroke, cap = StrokeCap.Butt))
}

/** Both sizes, as on the design's component board. */
@Composable
internal fun SpinnerSamples() {
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4), verticalAlignment = Alignment.CenterVertically) {
        Spinner()
        Spinner(size = SpinnerSize.Large)
    }
}

@Preview
@Composable
private fun SpinnerPreview() {
    ComponentPreview { SpinnerSamples() }
}
