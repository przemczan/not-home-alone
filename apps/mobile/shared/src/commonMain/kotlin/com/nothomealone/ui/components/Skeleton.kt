package com.nothomealone.ui.components

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.State
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_components_progress_loading
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/** One sweep of the shimmer, the CSS's 1.6 s; no motion token is a loop. */
private const val SHIMMER_MILLIS = 1_600

/** The shimmer band's opacity, as the CSS's. */
private const val SHIMMER_ALPHA = 0.7f

/** The shimmer of a [SkeletonGroup], so its blocks sweep together; null outside one. */
private val LocalShimmer = compositionLocalOf<State<Float>?> { null }

/**
 * A shimmer's progress from 0 (the band just off the left edge) to 1 (just off the right), or null
 * under reduced motion, when the blocks stay still.
 */
@Composable
private fun rememberShimmer(): State<Float>? {
    if (NhaTheme.reducedMotion) return null
    return rememberInfiniteTransition().animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(SHIMMER_MILLIS, easing = NhaEasing.easeOut), RepeatMode.Restart),
    )
}

/**
 * A grey block where content will be, on Foundation, sized by [modifier], with a band of light that
 * sweeps across it left to right every 1.6 s; it stays still under reduced motion. Screen readers skip
 * it: put the blocks of a loading screen in a [SkeletonGroup], which says it is loading.
 */
@Composable
fun Skeleton(
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(NhaRadius.xs),
) {
    val colors = NhaTheme.colors
    val shimmer = if (NhaTheme.reducedMotion) null else LocalShimmer.current ?: rememberShimmer()
    val highlight = colors.rowHover.copy(alpha = SHIMMER_ALPHA)
    Box(
        modifier =
            modifier
                .clearAndSetSemantics {}
                .clip(shape)
                .background(colors.accentPressed)
                .drawWithContent {
                    drawContent()
                    if (shimmer == null) return@drawWithContent
                    // The band is as wide as the block and moves from -100% to 100%, as the CSS's translateX.
                    val start = (shimmer.value * 2f - 1f) * size.width
                    drawRect(
                        Brush.horizontalGradient(
                            colors = listOf(Color.Transparent, highlight, Color.Transparent),
                            startX = start,
                            endX = start + size.width,
                        ),
                    )
                },
    )
}

/** A round [Skeleton] of [size], where a picture will be. */
@Composable
fun SkeletonCircle(
    size: Dp,
    modifier: Modifier = Modifier,
) {
    Skeleton(modifier = modifier.size(size), shape = CircleShape)
}

/**
 * The skeletons of one loading screen or list: screen readers read it as one item, [contentDescription]
 * ("Loading"), and its blocks shimmer together.
 */
@Composable
fun SkeletonGroup(
    modifier: Modifier = Modifier,
    contentDescription: String = stringResource(Res.string.mobile_components_progress_loading),
    content: @Composable () -> Unit,
) {
    val shimmer = rememberShimmer()
    Box(modifier = modifier.semantics(mergeDescendants = true) { this.contentDescription = contentDescription }) {
        CompositionLocalProvider(LocalShimmer provides shimmer, content = content)
    }
}

/** A list row loading, a picture and two lines at 80% and 55%, as on the design's component board. */
@Composable
internal fun SkeletonSamples() {
    SkeletonGroup {
        Row(
            modifier = Modifier.padding(vertical = NhaSpacing.space2),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SkeletonCircle(size = NhaSpacing.space10)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                Skeleton(modifier = Modifier.fillMaxWidth(LINE_ONE).height(NhaSpacing.space3Point5))
                Skeleton(modifier = Modifier.fillMaxWidth(LINE_TWO).height(NhaSpacing.space3Point5))
            }
        }
    }
}

private const val LINE_ONE = 0.8f
private const val LINE_TWO = 0.55f

@Preview
@Composable
private fun SkeletonPreview() {
    ComponentPreview { SkeletonSamples() }
}
