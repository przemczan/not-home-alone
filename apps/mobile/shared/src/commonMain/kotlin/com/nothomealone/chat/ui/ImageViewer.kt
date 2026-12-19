package com.nothomealone.chat.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.em
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import coil3.compose.AsyncImagePainter
import coil3.compose.LocalPlatformContext
import coil3.compose.rememberAsyncImagePainter
import coil3.request.ImageRequest
import coil3.size.Size
import com.composeunstyled.Text
import com.nothomealone.chat.data.MessageFile
import com.nothomealone.profile.LightSystemBarIcons
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_files_close_viewer
import com.nothomealone.resources.chat_files_download_original
import com.nothomealone.resources.chat_viewer_position
import com.nothomealone.resources.chat_viewer_share
import com.nothomealone.resources.ic_arrow_left
import com.nothomealone.resources.ic_download
import com.nothomealone.resources.ic_file_image
import com.nothomealone.resources.ic_share_2
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.theme.DarkColors
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaFontSize
import com.nothomealone.ui.theme.NhaLineHeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import kotlinx.coroutines.launch
import me.saket.telephoto.zoomable.ZoomSpec
import me.saket.telephoto.zoomable.ZoomableContentLocation
import me.saket.telephoto.zoomable.rememberZoomableState
import me.saket.telephoto.zoomable.zoomable
import org.jetbrains.compose.resources.stringResource
import kotlin.math.abs

/**
 * Design 7.7, full screen over the conversation: a message's [images], from the one at [initialIndex], each
 * its display copy (at most 1600 px, the server's) on a dark stage in both themes with white status bar
 * icons. The top bar names the [sender] and when it was sent ([sentAt]), with Close, Share and "Download
 * original"; the bottom one the image's name and, with several, "1 of 3". A sideways swipe moves between
 * them, telling [onPageChange]; pinch or a double tap zooms, a zoomed image pans, and a single tap hides
 * the bars or shows them again.
 *
 * Swiping an image that isn't zoomed up or down past a threshold closes the viewer, as do Back and Close:
 * the image shrinks and fades as the stage goes, then [onClose] is called. Under reduced motion it opens
 * and closes at once.
 */
@Composable
internal fun ImageViewer(
    images: List<MessageFile>,
    initialIndex: Int,
    sender: String,
    sentAt: String,
    onPageChange: (index: Int) -> Unit,
    onShare: (MessageFile) -> Unit,
    onDownload: (MessageFile) -> Unit,
    onClose: () -> Unit,
) {
    val reducedMotion = NhaTheme.reducedMotion
    val scope = rememberCoroutineScope()
    // 0 closed, 1 open: the stage fades in and the image grows to its size, and the other way on closing.
    val presence = remember { Animatable(if (reducedMotion) 1f else 0f) }
    // How far the image is dragged up or down to close the viewer, in px.
    val drag = remember { Animatable(0f) }
    var closing by remember { mutableStateOf(false) }
    var barsShown by rememberSaveable { mutableStateOf(true) }
    val latestOnClose by rememberUpdatedState(onClose)
    val close: () -> Unit = {
        if (!closing) {
            closing = true
            scope.launch {
                if (!reducedMotion) presence.animateTo(0f, tween(NhaDuration.durationBase, easing = NhaEasing.easeOut))
                latestOnClose()
            }
        }
    }
    LaunchedEffect(Unit) { presence.animateTo(1f, tween(NhaDuration.durationBase, easing = NhaEasing.easeOut)) }
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = true,
        onBackCompleted = close,
    )
    LightSystemBarIcons()
    val stage = stageColor()
    val pager = rememberPagerState(initialPage = initialIndex.coerceIn(0, images.lastIndex)) { images.size }
    val latestOnPageChange by rememberUpdatedState(onPageChange)
    LaunchedEffect(pager) { snapshotFlow { pager.currentPage }.collect { latestOnPageChange(it) } }

    NhaTheme(mode = ThemeMode.Dark) {
        BoxWithConstraints(
            modifier =
                Modifier
                    .fillMaxSize()
                    .drawBehind {
                        val dragged = abs(drag.value) / size.height
                        drawRect(stage, alpha = (presence.value * (1f - dragged * STAGE_FADE_PER_DRAG)).coerceIn(0f, 1f))
                    }
                    // Touches on the stage mustn't reach the conversation under it.
                    .pointerInput(Unit) { awaitPointerEventScope { while (true) awaitPointerEvent() } },
        ) {
            val height = constraints.maxHeight.toFloat()
            val threshold = with(LocalDensity.current) { DISMISS_DISTANCE.toPx() }
            HorizontalPager(
                state = pager,
                key = { images[it].id },
                beyondViewportPageCount = 1,
                modifier =
                    Modifier.fillMaxSize().graphicsLayer {
                        val dragged = (abs(drag.value) / height).coerceIn(0f, 1f)
                        val scale = (OPENING_SCALE + (1f - OPENING_SCALE) * presence.value) * (1f - dragged * SHRINK_PER_DRAG)
                        scaleX = scale
                        scaleY = scale
                        translationY = drag.value
                        alpha = presence.value
                    },
            ) { page ->
                ZoomablePage(
                    file = images[page],
                    onTap = { barsShown = !barsShown },
                    onDrag = { delta -> scope.launch { drag.snapTo(drag.value + delta) } },
                    onDragStopped = { velocity ->
                        if (abs(drag.value) > threshold || abs(velocity) > threshold * FLING_PER_DISTANCE) {
                            close()
                        } else if (reducedMotion) {
                            drag.snapTo(0f)
                        } else {
                            drag.animateTo(0f, tween(NhaDuration.durationBase, easing = NhaEasing.easeOut))
                        }
                    },
                )
            }
            val barsAlpha by animateFloatAsState(
                targetValue = if (barsShown && !closing && drag.value == 0f) 1f else 0f,
                animationSpec = tween(if (reducedMotion) 0 else NhaDuration.durationFast, easing = NhaEasing.easeOut),
            )
            if (barsAlpha > 0f) {
                val current = images[pager.currentPage.coerceIn(0, images.lastIndex)]
                ViewerTopBar(
                    sender = sender,
                    sentAt = sentAt,
                    onClose = close,
                    onShare = { onShare(current) },
                    onDownload = { onDownload(current) },
                    modifier = Modifier.align(Alignment.TopCenter).alpha(barsAlpha * presence.value),
                )
                ViewerBottomBar(
                    name = current.name,
                    position =
                        if (images.size > 1) {
                            stringResource(Res.string.chat_viewer_position, (pager.currentPage + 1).toString(), images.size.toString())
                        } else {
                            null
                        },
                    modifier = Modifier.align(Alignment.BottomCenter).alpha(barsAlpha * presence.value),
                )
            }
        }
    }
}

/**
 * One image: its thumbnail, which the bubble has loaded, while the display copy loads over a spinner, then
 * the display copy, fitted to the screen and zoomable. While it isn't zoomed, a vertical drag goes to
 * [onDrag] and its end, with its velocity, to [onDragStopped].
 */
@Composable
private fun ZoomablePage(
    file: MessageFile,
    onTap: () -> Unit,
    onDrag: (delta: Float) -> Unit,
    onDragStopped: suspend (velocity: Float) -> Unit,
) {
    val zoomState = rememberZoomableState(zoomSpec = ZoomSpec(maxZoomFactor = MAX_ZOOM))
    val context = LocalPlatformContext.current
    // Decoded whole, not at the screen's size, so a zoom shows the copy's own detail.
    val displayRequest =
        remember(file.displayUrl) {
            ImageRequest
                .Builder(context)
                .data(file.displayUrl)
                .size(Size.ORIGINAL)
                .build()
        }
    val display = rememberAsyncImagePainter(model = displayRequest)
    val thumbnail = rememberAsyncImagePainter(model = file.thumbnailUrl)
    val displayState by display.state.collectAsState()
    val thumbnailState by thumbnail.state.collectAsState()
    val shown =
        when {
            displayState is AsyncImagePainter.State.Success -> display
            thumbnailState is AsyncImagePainter.State.Success -> thumbnail
            else -> null
        }
    // Both copies are drawn fitted to the screen, so the display copy takes the thumbnail's place exactly and
    // the zoom's base stays 1. Drawn at their own sizes instead, the zoom learnt the display copy's size a frame
    // after drawing it, and for that frame scaled it up as far as the much smaller thumbnail: a flash of it.
    val shownSize = shown?.intrinsicSize
    LaunchedEffect(shownSize) {
        if (shownSize != null) zoomState.setContentLocation(ZoomableContentLocation.scaledToFitAndCenterAligned(shownSize))
    }
    val zoomed = (zoomState.zoomFraction ?: 0f) > 0f
    Box(
        modifier =
            Modifier
                .fillMaxSize()
                .draggable(
                    orientation = Orientation.Vertical,
                    enabled = !zoomed,
                    state = rememberDraggableState(onDrag),
                    onDragStopped = { velocity -> onDragStopped(velocity) },
                ).zoomable(zoomState, onClick = { onTap() }),
        contentAlignment = Alignment.Center,
    ) {
        if (shown != null) {
            Image(painter = shown, contentDescription = file.name, contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize())
        }
        when (displayState) {
            is AsyncImagePainter.State.Error -> {
                if (shown == null) {
                    Icon(
                        icon = Res.drawable.ic_file_image,
                        contentDescription = null,
                        size = NhaSpacing.space8,
                        tint = NhaTheme.colors.mutedForeground,
                    )
                }
            }

            is AsyncImagePainter.State.Success -> {}

            else -> {
                Spinner()
            }
        }
    }
}

/** Close, the sender and when they sent it, Share and "Download original", over the stage (`.chat-stage`). */
@Composable
private fun ViewerTopBar(
    sender: String,
    sentAt: String,
    onClose: () -> Unit,
    onShare: () -> Unit,
    onDownload: () -> Unit,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .windowInsetsPadding(WindowInsets.statusBars.union(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal)))
                .heightIn(min = NhaSpacing.topbarHeight)
                .padding(NhaSpacing.space1),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(
            icon = Res.drawable.ic_arrow_left,
            contentDescription = stringResource(Res.string.chat_files_close_viewer),
            onClick = onClose,
        )
        Column(modifier = Modifier.weight(1f).padding(start = NhaSpacing.space1)) {
            Text(
                text = sender,
                style =
                    NhaTheme.typography.pageTitle.copy(
                        fontSize = NhaFontSize.textLg,
                        lineHeight = NhaLineHeight.leadingSnug.em,
                    ),
                color = colors.foreground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                text = sentAt,
                style = NhaTheme.typography.bodySm.copy(lineHeight = NhaLineHeight.leadingSnug.em),
                color = colors.foreground.copy(alpha = SECONDARY_ALPHA),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        IconButton(icon = Res.drawable.ic_share_2, contentDescription = stringResource(Res.string.chat_viewer_share), onClick = onShare)
        IconButton(
            icon = Res.drawable.ic_download,
            contentDescription = stringResource(Res.string.chat_files_download_original),
            onClick = onDownload,
        )
    }
}

/** The image's name, and its place among several, "1 of 3". */
@Composable
private fun ViewerBottomBar(
    name: String,
    position: String?,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .windowInsetsPadding(WindowInsets.navigationBars.union(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal)))
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space3, bottom = NhaSpacing.space4),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = name,
            style = NhaTheme.typography.label,
            color = colors.foreground,
            maxLines = 1,
            overflow = TextOverflow.MiddleEllipsis,
            modifier = Modifier.weight(1f),
        )
        if (position != null) {
            Text(
                text = position,
                style = NhaTheme.typography.mono,
                color = colors.foreground.copy(alpha = SECONDARY_ALPHA),
                modifier = Modifier.padding(start = NhaSpacing.space3),
            )
        }
    }
}

/**
 * The stage: the inverse surface in the light theme, and the sunken one in the dark, where the inverse
 * surface turns light (design 7.7).
 */
@Composable
private fun stageColor(): Color {
    val colors = NhaTheme.colors
    return if (colors == DarkColors) colors.muted else colors.inverse
}

/** How far an image is dragged up or down to close the viewer on letting go. */
private val DISMISS_DISTANCE = NhaSpacing.space24

/** A fling closes it too: one faster than this many [DISMISS_DISTANCE]s a second. */
private const val FLING_PER_DISTANCE = 8f

/** How much the image shrinks for a drag the screen's height; it shrinks back into place on letting go. */
private const val SHRINK_PER_DRAG = 0.4f

/** How fast the stage fades as the image is dragged: gone at two thirds of the screen's height. */
private const val STAGE_FADE_PER_DRAG = 1.5f

/** The image's size as the viewer starts to open, and as it finishes closing. */
private const val OPENING_SCALE = 0.9f

/** As far as a display copy of 1600 px zooms on a phone's screen. */
private const val MAX_ZOOM = 4f

/** The time and the position, at the design's 80 % over the stage. */
private const val SECONDARY_ALPHA = 0.8f
