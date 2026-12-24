package com.nothomealone.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import coil3.compose.AsyncImagePainter
import coil3.compose.rememberAsyncImagePainter
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_play
import com.nothomealone.ui.theme.DarkColors
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource

/**
 * A picture filling its place, cropped to it: from [model], its address or a whole request, once loaded, or the
 * [fallback] icon when it can't be or there is none. A [video]'s poster has a play mark over it. The place brings the
 * fill behind it and the spoken label.
 */
@Composable
internal fun Thumbnail(
    model: Any?,
    fallback: DrawableResource,
    video: Boolean,
) {
    val painter = rememberAsyncImagePainter(model = model, contentScale = ContentScale.Crop)
    val state by painter.state.collectAsState()
    val failed = model == null || state is AsyncImagePainter.State.Error
    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        if (failed) {
            Icon(icon = fallback, contentDescription = null, size = NhaSpacing.space6, tint = NhaTheme.colors.mutedForeground)
        } else if (state is AsyncImagePainter.State.Success) {
            Image(painter = painter, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        }
        if (video && !failed) PlayMark()
    }
}

/**
 * A picture in a row's lead slot, such as a photo to send, cropped over the [fallback] icon's tile, which shows while it
 * loads and when it can't. [model] is an address, a file's path or a whole request; null for what has no picture.
 */
@Composable
internal fun LeadPicture(
    model: Any?,
    fallback: DrawableResource,
) {
    LeadTile(icon = fallback)
    if (model == null) return
    val painter = rememberAsyncImagePainter(model = model, contentScale = ContentScale.Crop)
    val state by painter.state.collectAsState()
    if (state is AsyncImagePainter.State.Success) {
        Image(
            painter = painter,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.size(NhaSpacing.controlMd).clip(RoundedCornerShape(NhaRadius.lead)),
        )
    }
}

/** A dark disc with a light triangle, the same in both themes. */
@Composable
private fun PlayMark() {
    Box(
        modifier = Modifier.size(NhaSpacing.space12).background(DarkColors.overlay, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon = Res.drawable.ic_play, contentDescription = null, size = NhaSpacing.space6, tint = DarkColors.foreground)
    }
}
