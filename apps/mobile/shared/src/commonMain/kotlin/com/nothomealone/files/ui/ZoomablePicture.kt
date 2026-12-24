package com.nothomealone.files.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import coil3.compose.AsyncImagePainter
import coil3.compose.LocalPlatformContext
import coil3.compose.rememberAsyncImagePainter
import coil3.request.ImageRequest
import coil3.size.Size
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_file_image
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import me.saket.telephoto.zoomable.ZoomSpec
import me.saket.telephoto.zoomable.ZoomableContentLocation
import me.saket.telephoto.zoomable.rememberZoomableState
import me.saket.telephoto.zoomable.zoomable

/** As far as a display copy of 1600 px zooms on a phone's screen. */
private const val MAX_ZOOM = 4f

/**
 * One image: its thumbnail, which the screen under it has loaded, while the display copy loads over a spinner, then
 * the display copy, fitted to the screen. A pinch or a double tap zooms, and a zoomed image pans, at its edge handing
 * the swipe on to what pages the images. A single tap does [onTap], which screen readers offer as [tapLabel]. While
 * the image isn't zoomed, a vertical drag goes to [onDrag] and its end, with its velocity, to [onDragStopped].
 */
@Composable
internal fun ZoomablePicture(
    picture: Picture,
    tapLabel: String,
    onTap: () -> Unit,
    onDrag: (delta: Float) -> Unit,
    onDragStopped: suspend (velocity: Float) -> Unit,
) {
    val zoomState = rememberZoomableState(zoomSpec = ZoomSpec(maxZoomFactor = MAX_ZOOM))
    val context = LocalPlatformContext.current
    // Decoded whole, not at the screen's size, so a zoom shows the copy's own detail.
    val displayRequest =
        remember(picture) {
            ImageRequest
                .Builder(context)
                .picture(picture.displayUrl, picture.keptOnDisk)
                .size(Size.ORIGINAL)
                .build()
        }
    val display = rememberAsyncImagePainter(model = displayRequest)
    val thumbnailRequest =
        remember(picture) { ImageRequest.Builder(context).picture(picture.thumbnailUrl, picture.keptOnDisk).build() }
    val thumbnail = rememberAsyncImagePainter(model = thumbnailRequest)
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
                ).zoomable(zoomState, onClick = { onTap() })
                .semantics(mergeDescendants = true) {
                    onClick(tapLabel) {
                        onTap()
                        true
                    }
                },
        contentAlignment = Alignment.Center,
    ) {
        if (shown != null) {
            Image(painter = shown, contentDescription = picture.name, contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize())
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
