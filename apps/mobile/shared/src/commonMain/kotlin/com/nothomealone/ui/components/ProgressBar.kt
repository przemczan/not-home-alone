package com.nothomealone.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import com.composeunstyled.Indicator
import com.composeunstyled.UnstyledProgress
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaColors
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/** The fill colour of a [ProgressBar], as on the web. */
enum class ProgressBarVariant {
    /** Ember: progress under way. */
    Default,

    /** Green: done, such as an upload that went through. */
    Success,

    /** Red: failed, such as an upload that stopped. */
    Danger,

    /** Amber: going the wrong way, such as an update rolling back. */
    Warning,

    /** The one of several bars to look at, in `primary`: your vote, or the winner. */
    Strong,

    /** Grey: the other bars beside a [Strong] one. */
    Quiet,
}

/** How high a [ProgressBar] is. */
enum class ProgressBarSize(
    internal val height: Dp,
) {
    /** 4 dp. */
    Default(NhaSpacing.space1),

    /** 6 dp: bars to compare, such as a vote's. */
    Large(NhaSpacing.space1Point5),
}

/** The indeterminate segment's width, a share of the track. */
private const val SEGMENT_FRACTION = 0.4f

/** Where the segment starts, so its first frame, and its still frame under reduced motion, show it on the track. */
private const val SEGMENT_PHASE = 0.35f

/** One sweep of the indeterminate segment, as long as a skeleton's shimmer; no motion token is a loop. */
private const val SWEEP_MILLIS = 1_600

/**
 * How far something has got, on Unstyled Progress: a track, 4 dp high unless [size] says more, filled to [progress]
 * (0 to 1) in the [variant]'s colour, the width of its parent. A null [progress] is indeterminate: a segment slides
 * along the track, and stands still under reduced motion. Screen readers read the range, or that it is
 * busy, with the optional [contentDescription] naming what it is for.
 */
@Composable
fun ProgressBar(
    progress: Float?,
    modifier: Modifier = Modifier,
    contentDescription: String? = null,
    variant: ProgressBarVariant = ProgressBarVariant.Default,
    size: ProgressBarSize = ProgressBarSize.Default,
) {
    val colors = NhaTheme.colors
    val fill = progressBarFill(variant, colors)
    // Rounded to half the track's height, the CSS's 2px on its 4.
    val shape = RoundedCornerShape(percent = 50)
    val track =
        modifier
            .fillMaxWidth()
            .height(size.height)
            .then(if (contentDescription != null) Modifier.semantics { this.contentDescription = contentDescription } else Modifier)
            .clip(shape)
            // The CSS's chart track: gray-100 light and gray-800 dark, which is `secondary`; `muted` is the page colour.
            .background(colors.secondary)
    if (progress != null) {
        UnstyledProgress(progress = progress.coerceIn(0f, 1f), modifier = track) {
            Indicator(modifier = Modifier.background(fill, shape))
        }
    } else {
        // Read only while drawing, so the sliding segment redraws each frame without recomposing.
        val phase =
            if (NhaTheme.reducedMotion) {
                null
            } else {
                rememberInfiniteTransition()
                    .animateFloat(
                        initialValue = 0f,
                        targetValue = 1f,
                        animationSpec = infiniteRepeatable(tween(SWEEP_MILLIS, easing = LinearEasing), RepeatMode.Restart),
                    )
            }
        UnstyledProgress(modifier = track) {
            Box(
                modifier =
                    Modifier.fillMaxSize().drawBehind {
                        // The segment's start runs from just off the left edge to the right edge.
                        val travel = ((phase?.value ?: 0f) + SEGMENT_PHASE) % 1f
                        val start = (-SEGMENT_FRACTION + travel * (1f + SEGMENT_FRACTION)) * this.size.width
                        val radius = CornerRadius(this.size.height / 2)
                        drawRoundRect(fill, Offset(start, 0f), Size(this.size.width * SEGMENT_FRACTION, this.size.height), radius)
                    },
            )
        }
    }
}

private fun progressBarFill(
    variant: ProgressBarVariant,
    colors: NhaColors,
): Color =
    when (variant) {
        ProgressBarVariant.Default -> colors.brand
        ProgressBarVariant.Success -> colors.success
        ProgressBarVariant.Danger -> colors.destructive
        ProgressBarVariant.Warning -> colors.warning
        ProgressBarVariant.Strong -> colors.primary
        ProgressBarVariant.Quiet -> colors.input
    }

/** 64% as on the design's component board, a finished one, and one that doesn't know how far it is. */
@Composable
internal fun ProgressBarSamples() {
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4)) {
        ProgressBar(progress = 0.64f)
        ProgressBar(progress = 1f, variant = ProgressBarVariant.Success)
        ProgressBar(progress = null)
    }
}

@Preview
@Composable
private fun ProgressBarPreview() {
    ComponentPreview { ProgressBarSamples() }
}
