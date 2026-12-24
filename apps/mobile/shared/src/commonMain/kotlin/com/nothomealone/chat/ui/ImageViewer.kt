package com.nothomealone.chat.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.PagerState
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.GraphicsLayerScope
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.chat.data.MessageFile
import com.nothomealone.profile.LightSystemBarIcons
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_screens_only_picture
import com.nothomealone.resources.chat_screens_show_title_and_dock
import com.nothomealone.ui.components.DockState
import com.nothomealone.ui.components.PictureLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource
import kotlin.math.abs

/**
 * The [images] over the screen they were opened from, one at a time on black, from the one at [initialIndex]: each
 * its display copy, at most 1600 px. Over it are the [title], the [status] and the [dock], which a tap hides and
 * another brings back, as does a snackbar in the dock. A sideways swipe moves between the images, telling
 * [onPageChange].
 *
 * Swiping an image that isn't zoomed up or down past a threshold closes the viewer, as do both Backs: the image
 * shrinks and fades as the black goes, then [onClose] is called. Under reduced motion it opens and closes at once.
 */
@Composable
internal fun ImageViewer(
    images: List<MessageFile>,
    initialIndex: Int,
    title: String,
    status: ScreenStatus,
    snackbar: SnackbarHostState,
    dock: @Composable (DockState) -> Unit,
    onPageChange: (index: Int) -> Unit,
    onClose: () -> Unit,
) {
    val motion = rememberViewerMotion(onClose)
    var partsShown by rememberSaveable { mutableStateOf(true) }
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = true,
        onBackCompleted = motion::close,
    )
    LightSystemBarIcons()
    val pager = rememberPagerState(initialPage = initialIndex.coerceIn(0, images.lastIndex)) { images.size }
    val latestOnPageChange by rememberUpdatedState(onPageChange)
    LaunchedEffect(pager) { snapshotFlow { pager.currentPage }.collect { latestOnPageChange(it) } }
    // It shows in the dock, so it mustn't come and go unseen.
    LaunchedEffect(snackbar.currentSnackbar) { if (snackbar.currentSnackbar != null) partsShown = true }
    PictureLayout(
        title = title,
        status = status,
        onBack = motion::close,
        partsShown = partsShown && motion.still,
        stageAlpha = motion::stageAlpha,
        dock = dock,
    ) {
        Pictures(
            images = images,
            pager = pager,
            motion = motion,
            tapLabel =
                stringResource(
                    if (partsShown) Res.string.chat_screens_only_picture else Res.string.chat_screens_show_title_and_dock,
                ),
            onTap = { partsShown = !partsShown },
        )
    }
}

@Composable
private fun Pictures(
    images: List<MessageFile>,
    pager: PagerState,
    motion: ViewerMotion,
    tapLabel: String,
    onTap: () -> Unit,
) {
    val threshold = with(LocalDensity.current) { DISMISS_DISTANCE.toPx() }
    HorizontalPager(
        state = pager,
        key = { images[it].id },
        beyondViewportPageCount = 1,
        modifier =
            Modifier
                .fillMaxSize()
                .onSizeChanged { motion.height = it.height.toFloat() }
                .graphicsLayer { with(motion) { place() } },
    ) { page ->
        ZoomablePicture(
            file = images[page],
            tapLabel = tapLabel,
            onTap = onTap,
            onDrag = motion::drag,
            onDragStopped = { velocity -> motion.letGo(velocity, threshold) },
        )
    }
}

/** How far the viewer is open, and the image dragged up or down to close it. */
@Stable
private class ViewerMotion(
    private val scope: CoroutineScope,
    private val reducedMotion: Boolean,
    private val onClosed: () -> Unit,
) {
    /** 0 closed, 1 open: the black fades in and the image grows to its size, and the other way on closing. */
    private val presence = Animatable(if (reducedMotion) 1f else 0f)

    /** How far the image is dragged, in px. */
    private val dragged = Animatable(0f)
    private var closing by mutableStateOf(false)

    /** The screen's height, in px. */
    var height by mutableStateOf(0f)

    /** Whether the image rests in its place, so what is over it may show. */
    val still by derivedStateOf { !closing && dragged.value == 0f }

    private val draggedShare: Float get() = if (height > 0f) (abs(dragged.value) / height).coerceIn(0f, 1f) else 0f

    suspend fun open() {
        presence.animateTo(1f, tween(NhaDuration.durationBase, easing = NhaEasing.easeOut))
    }

    fun close() {
        if (closing) return
        closing = true
        scope.launch {
            if (!reducedMotion) presence.animateTo(0f, tween(NhaDuration.durationBase, easing = NhaEasing.easeOut))
            onClosed()
        }
    }

    fun drag(delta: Float) {
        scope.launch { dragged.snapTo(dragged.value + delta) }
    }

    /** Closes the viewer when the image was dragged or flung past [threshold], else puts the image back. */
    suspend fun letGo(
        velocity: Float,
        threshold: Float,
    ) {
        when {
            abs(dragged.value) > threshold || abs(velocity) > threshold * FLING_PER_DISTANCE -> close()
            reducedMotion -> dragged.snapTo(0f)
            else -> dragged.animateTo(0f, tween(NhaDuration.durationBase, easing = NhaEasing.easeOut))
        }
    }

    fun stageAlpha(): Float = (presence.value * (1f - draggedShare * STAGE_FADE_PER_DRAG)).coerceIn(0f, 1f)

    fun GraphicsLayerScope.place() {
        val scale = (OPENING_SCALE + (1f - OPENING_SCALE) * presence.value) * (1f - draggedShare * SHRINK_PER_DRAG)
        scaleX = scale
        scaleY = scale
        translationY = dragged.value
        alpha = presence.value
    }
}

@Composable
private fun rememberViewerMotion(onClose: () -> Unit): ViewerMotion {
    val latestOnClose by rememberUpdatedState(onClose)
    val scope = rememberCoroutineScope()
    val reducedMotion = NhaTheme.reducedMotion
    val motion = remember { ViewerMotion(scope, reducedMotion, onClosed = { latestOnClose() }) }
    LaunchedEffect(motion) { motion.open() }
    return motion
}

/** How far an image is dragged up or down to close the viewer on letting go. */
private val DISMISS_DISTANCE = NhaSpacing.space24

/** A fling closes it too: one faster than this many [DISMISS_DISTANCE]s a second. */
private const val FLING_PER_DISTANCE = 8f

/** How much the image shrinks for a drag the screen's height; it grows back on letting go. */
private const val SHRINK_PER_DRAG = 0.4f

/** How fast the black fades as the image is dragged: gone at two thirds of the screen's height. */
private const val STAGE_FADE_PER_DRAG = 1.5f

/** The image's size as the viewer starts to open, and as it finishes closing. */
private const val OPENING_SCALE = 0.9f
