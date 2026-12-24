package com.nothomealone.location.places

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/**
 * A pin that stays in the middle while the map moves under it, its tip on the spot, with the place's circle of [radius]
 * dp around it once the map's scale is known.
 */
@Composable
internal fun PinOverMap(
    radius: Float?,
    modifier: Modifier = Modifier,
) {
    val ink = NhaTheme.colors.foreground
    Box(modifier = modifier.testTag("location-place-pin"), contentAlignment = Alignment.Center) {
        if (radius != null) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val size = radius.dp.toPx()
                drawCircle(ink.copy(alpha = CIRCLE_FILL_OPACITY), size)
                drawCircle(ink, size, style = Stroke(width = NhaSpacing.space0Point5.toPx()))
            }
        }
        Icon(
            icon = Res.drawable.ic_map_pin,
            contentDescription = null,
            size = PIN_SIZE,
            tint = ink,
            // The icon keeps a little room under the tip: a twelfth of its height.
            modifier = Modifier.offset(y = -PIN_SIZE / 2 + PIN_SIZE / 12),
        )
    }
}

private val PIN_SIZE = NhaSpacing.space13
private const val CIRCLE_FILL_OPACITY = 0.09f
