package com.nothomealone.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import coil3.compose.AsyncImagePainter
import coil3.compose.rememberAsyncImagePainter
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_play
import com.nothomealone.ui.theme.DarkColors
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource

/**
 * A picture filling its place, cropped to it: from [url] once loaded, or the [fallback] icon when it can't be or there
 * is none. A [video]'s poster has a play mark over it. The place brings the fill behind it and the spoken label.
 */
@Composable
internal fun Thumbnail(
    url: String?,
    fallback: DrawableResource,
    video: Boolean,
) {
    val painter = rememberAsyncImagePainter(model = url, contentScale = ContentScale.Crop)
    val state by painter.state.collectAsState()
    val failed = url == null || state is AsyncImagePainter.State.Error
    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        if (failed) {
            Icon(icon = fallback, contentDescription = null, size = NhaSpacing.space6, tint = NhaTheme.colors.mutedForeground)
        } else if (state is AsyncImagePainter.State.Success) {
            Image(painter = painter, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        }
        if (video && !failed) PlayMark()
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
