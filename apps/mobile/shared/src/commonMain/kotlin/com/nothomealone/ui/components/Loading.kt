package com.nothomealone.ui.components

import androidx.compose.animation.core.animate
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.util.lerp
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaScreenMotion
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** Room for the spinner in a panel or a section, about what a short one takes once loaded. */
private val PartLoadingHeight: Dp = NhaSpacing.space24

/**
 * Whether what loads takes long enough to say so: false for the first moment after this is first composed, so a quick load
 * shows no loading state at all. Call it only while loading (docs/mobile-app/ui-guidelines.md, section 7).
 */
@Composable
internal fun loadIsSlow(): Boolean {
    var slow by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        delay(NhaScreenMotion.delayLoading.toLong())
        slow = true
    }
    return slow
}

/** The status line while something loads: empty at first, then [getting]. Call it only while loading. */
@Composable
internal fun gettingStatus(getting: StringResource): ScreenStatus = ScreenStatus(if (loadIsSlow()) stringResource(getting) else "")

/** A screen whose content is loading: once that is slow, a spinner in the middle of what the header and the dock leave free. */
@Composable
fun ScreenLoading(
    padding: PaddingValues,
    modifier: Modifier = Modifier,
) = LateSpinner(SpinnerSize.Large, modifier.fillMaxSize().padding(padding))

/** A panel, or one section of a screen, whose content is loading: once that is slow, a spinner in the middle of a fixed height. */
@Composable
fun PartLoading(modifier: Modifier = Modifier) = LateSpinner(SpinnerSize.Default, modifier.fillMaxWidth().height(PartLoadingHeight))

@Composable
private fun LateSpinner(
    size: SpinnerSize,
    modifier: Modifier,
) {
    val slow = loadIsSlow()
    val currentSlow by rememberUpdatedState(slow)
    val entrance = LocalLoadedEntrance.current
    val place = remember { LoadingPlace() }
    DisposableEffect(entrance, place) { onDispose { entrance?.loaded(place, fades = currentSlow) } }
    Box(modifier = modifier.onPlaced { place.top = entrance?.topOf(it) ?: 0f }, contentAlignment = Alignment.Center) {
        if (slow) ShownSpinner(size)
    }
}

@Composable
private fun ShownSpinner(size: SpinnerSize) {
    Spinner(
        size = size,
        modifier = Modifier.fadesInOnce(NhaDuration.durationFast).semantics { liveRegion = LiveRegionMode.Polite },
    )
}

/** Fades in as it first appears, or is there at once with reduced motion. */
@Composable
internal fun Modifier.fadesInOnce(durationMillis: Int): Modifier {
    val reducedMotion = NhaTheme.reducedMotion
    var shown by remember { mutableStateOf(reducedMotion) }
    LaunchedEffect(Unit) { shown = true }
    val alpha by animateFloatAsState(if (shown) 1f else 0f, tween(durationMillis))
    return graphicsLayer { this.alpha = alpha }
}

/**
 * Where what is loading stands, which is where its content will be: its [top] in the [LoadedEntrance]'s content, noted
 * while it is there, since it can't be asked once it is gone.
 */
internal class LoadingPlace {
    var top = 0f
}

/** The [LoadedEntrance] of the screen or panel around what is loading; null outside both. */
internal val LocalLoadedEntrance = staticCompositionLocalOf<LoadedEntrance?> { null }

/**
 * How loaded content takes the spinner's place in a screen or a panel: it fades in, from where the spinner stood down, and a
 * panel eases to its new height. Content that was there at once, or loaded before a spinner showed, doesn't fade.
 */
@Stable
internal class LoadedEntrance(
    private val scope: CoroutineScope,
    private val reducedMotion: Boolean,
) {
    /** How far the content has come in, from 0 to 1. */
    private var share by mutableFloatStateOf(1f)
    private var fades = false
    private var fadesFrom = 0f
    private var heightBefore = 0
    private var height = 0
    private var coordinates: LayoutCoordinates? = null
    private var entering: Job? = null

    /** How far down the content [placed] stands. */
    fun topOf(placed: LayoutCoordinates): Float = coordinates?.takeIf { it.isAttached }?.localPositionOf(placed, Offset.Zero)?.y ?: 0f

    /** What stood at [place] has loaded, or couldn't. */
    fun loaded(
        place: LoadingPlace,
        fades: Boolean,
    ) {
        if (reducedMotion) return
        this.fades = fades
        fadesFrom = place.top
        heightBefore = height
        share = 0f
        entering?.cancel()
        entering =
            scope.launch {
                animate(0f, 1f, animationSpec = tween(NhaDuration.durationBase, easing = NhaEasing.easeOut)) { value, _ -> share = value }
            }
    }

    /** The height of a panel whose content is [loaded] pixels high, on its way there from what it was. */
    fun easedHeight(loaded: Int): Int = (if (share == 1f) loaded else lerp(heightBefore, loaded, share)).also { height = it }

    fun Modifier.fadesIn(): Modifier =
        onPlaced { coordinates = it }.drawWithContent {
            if (share == 1f || !fades) return@drawWithContent drawContent()
            val top = fadesFrom.coerceIn(0f, size.height)
            clipRect(bottom = top) { this@drawWithContent.drawContent() }
            val rest = Rect(0f, top, size.width, size.height)
            drawIntoCanvas { canvas ->
                canvas.saveLayer(rest, Paint().apply { alpha = share })
                clipRect(top = top) { this@drawWithContent.drawContent() }
                canvas.restore()
            }
        }
}

@Composable
internal fun rememberLoadedEntrance(): LoadedEntrance {
    val scope = rememberCoroutineScope()
    val reducedMotion = NhaTheme.reducedMotion
    return remember(scope, reducedMotion) { LoadedEntrance(scope, reducedMotion) }
}
