package com.nothomealone.ui.components

import androidx.compose.animation.core.animate
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.Velocity
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_user
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.mobile_catalogue_pull_to_refresh_general
import com.nothomealone.resources.mobile_catalogue_pull_to_refresh_general_message
import com.nothomealone.resources.mobile_catalogue_pull_to_refresh_holidays
import com.nothomealone.resources.mobile_catalogue_pull_to_refresh_holidays_message
import com.nothomealone.resources.mobile_catalogue_pull_to_refresh_tomek
import com.nothomealone.resources.mobile_catalogue_pull_to_refresh_tomek_message
import com.nothomealone.resources.mobile_components_pull_to_refresh_refresh
import com.nothomealone.resources.mobile_components_pull_to_refresh_refreshing
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource
import kotlin.math.roundToInt

/** How far the list moves for each dp the finger drags, so the pull feels held back. */
private const val PULL_RESISTANCE = 0.5f

/** How far past the threshold the list can be pulled, as a multiple of it. */
private const val MAX_PULL = 1.5f

/** The pull past which letting go refreshes, and where the list rests while refreshing: "about 72 dp". */
private val RefreshThreshold = NhaSpacing.space18

/** The handle's diameter, as the CSS's `.ptr`. */
private val HandleSize = NhaSpacing.space10

/** The gap between the handle and the top while refreshing, as on the design. */
private val HandleTop = NhaSpacing.space4

/**
 * Pull to refresh for a list root, on Foundation nested scroll: dragging down at the top of the
 * scrolling [content] (a LazyColumn, or a Column with verticalScroll) moves it with the finger, held
 * back, and brings down a round handle whose arc fills as it is pulled. Letting go past 72 dp calls
 * [onRefresh]; earlier, it springs back. The caller owns [refreshing]: while it is true the list rests
 * 72 dp down under a spinning handle, which TalkBack reads as "Refreshing"; once it is false the list
 * slides back up. Nothing slides under reduced motion. TalkBack users refresh with the container's
 * "Refresh" action instead of the gesture. While not [enabled] there is no pull and no action.
 */
@Composable
fun PullToRefresh(
    refreshing: Boolean,
    onRefresh: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    content: @Composable () -> Unit,
) {
    val thresholdPx = with(LocalDensity.current) { RefreshThreshold.toPx() }
    val reducedMotion by rememberUpdatedState(NhaTheme.reducedMotion)
    val scope = rememberCoroutineScope()
    val currentRefreshing by rememberUpdatedState(refreshing)
    val currentOnRefresh by rememberUpdatedState(onRefresh)
    val currentEnabled by rememberUpdatedState(enabled)
    var distance by remember { mutableFloatStateOf(if (refreshing) thresholdPx else 0f) }
    var settling by remember { mutableStateOf<Job?>(null) }

    fun settle() {
        settling?.cancel()
        settling =
            scope.launch {
                val target = if (currentRefreshing) thresholdPx else 0f
                if (reducedMotion) {
                    distance = target
                } else {
                    animate(distance, target, animationSpec = tween(NhaDuration.durationBase, easing = NhaEasing.easeOut)) { value, _ ->
                        distance = value
                    }
                }
            }
    }

    LaunchedEffect(refreshing) { settle() }

    val connection =
        remember(thresholdPx) {
            object : NestedScrollConnection {
                // Scrolling back up while pulled takes the pull back before the list scrolls.
                override fun onPreScroll(
                    available: Offset,
                    source: NestedScrollSource,
                ): Offset {
                    if (source != NestedScrollSource.UserInput || currentRefreshing || available.y >= 0f ||
                        distance <= 0f
                    ) {
                        return Offset.Zero
                    }
                    settling?.cancel()
                    val taken = maxOf(available.y, -distance / PULL_RESISTANCE)
                    distance += taken * PULL_RESISTANCE
                    return Offset(0f, taken)
                }

                // What the list can't scroll down at its top pulls the handle.
                override fun onPostScroll(
                    consumed: Offset,
                    available: Offset,
                    source: NestedScrollSource,
                ): Offset {
                    if (!currentEnabled || currentRefreshing || source != NestedScrollSource.UserInput ||
                        available.y <= 0f
                    ) {
                        return Offset.Zero
                    }
                    settling?.cancel()
                    distance = (distance + available.y * PULL_RESISTANCE).coerceAtMost(thresholdPx * MAX_PULL)
                    return Offset(0f, available.y)
                }

                override suspend fun onPreFling(available: Velocity): Velocity {
                    if (currentRefreshing || distance <= 0f) return Velocity.Zero
                    if (distance >= thresholdPx) {
                        currentOnRefresh()
                        // Lets the caller's refreshing land, so the list rests where it should.
                        withFrameNanos { }
                    }
                    settle()
                    return available
                }
            }
        }

    val refreshLabel = stringResource(Res.string.mobile_components_pull_to_refresh_refresh)
    Box(
        modifier =
            modifier
                .semantics {
                    if (enabled && !refreshing) {
                        customActions =
                            listOf(
                                CustomAccessibilityAction(refreshLabel) {
                                    currentOnRefresh()
                                    true
                                },
                            )
                    }
                }.clipToBounds()
                .nestedScroll(connection),
    ) {
        Box(modifier = Modifier.graphicsLayer { translationY = distance }) { content() }
        if (refreshing || distance > 0f) {
            PullToRefreshHandle(
                refreshing = refreshing,
                progress = { (distance / thresholdPx).coerceIn(0f, 1f) },
                modifier =
                    Modifier
                        .align(Alignment.TopCenter)
                        .offset { IntOffset(0, (distance - (HandleSize + HandleTop).toPx()).roundToInt()) },
            )
        }
    }
}

/**
 * The round handle: while pulled, an arc that fills with [progress]; while [refreshing], a turning
 * [Spinner], read as "Refreshing" in a polite live region.
 */
@Composable
internal fun PullToRefreshHandle(
    refreshing: Boolean,
    progress: () -> Float,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val refreshingLabel = stringResource(Res.string.mobile_components_pull_to_refresh_refreshing)
    Box(
        modifier =
            modifier
                .size(HandleSize)
                .then(NhaTheme.shadows.md.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(CircleShape, shadow) })
                .background(colors.popover, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        if (refreshing) {
            Spinner(
                contentDescription = refreshingLabel,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
        } else {
            val stroke = SpinnerSize.Default.stroke
            Canvas(modifier = Modifier.size(SpinnerSize.Default.diameter).clearAndSetSemantics {}) {
                drawSpinnerRing(
                    stroke = stroke.toPx(),
                    track = colors.secondary,
                    arc = colors.brand,
                    startAngle = ARC_START,
                    sweepAngle = progress() * FULL_ARC,
                )
            }
        }
    }
}

private const val FULL_ARC = 360f

/** The handle refreshing over the top of a chat list, as on the design's pull-to-refresh screen. */
@Composable
internal fun PullToRefreshSamples() {
    PullToRefresh(refreshing = true, onRefresh = {}, modifier = Modifier.fillMaxWidth()) {
        Column {
            ListRow(
                title = stringResource(Res.string.mobile_catalogue_pull_to_refresh_general),
                supportingText = stringResource(Res.string.mobile_catalogue_pull_to_refresh_general_message),
                leading = { Icon(icon = Res.drawable.ic_users, contentDescription = null) },
            )
            ListRow(
                title = stringResource(Res.string.mobile_catalogue_pull_to_refresh_tomek),
                supportingText = stringResource(Res.string.mobile_catalogue_pull_to_refresh_tomek_message),
                leading = { Icon(icon = Res.drawable.ic_user, contentDescription = null) },
            )
            ListRow(
                title = stringResource(Res.string.mobile_catalogue_pull_to_refresh_holidays),
                supportingText = stringResource(Res.string.mobile_catalogue_pull_to_refresh_holidays_message),
                leading = { Icon(icon = Res.drawable.ic_message_circle, contentDescription = null) },
            )
        }
    }
}

@Preview
@Composable
private fun PullToRefreshPreview() {
    ComponentPreview { PullToRefreshSamples() }
}
