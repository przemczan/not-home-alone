package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource

/** The design's `.ico-tile`: 40 dp, the neutral tint with its border, or the accent's tint without one. */
@Composable
fun IconTile(
    icon: DrawableResource,
    accent: Boolean,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.md)
    Box(
        modifier =
            modifier
                .size(NhaSpacing.space10)
                .background(if (accent) colors.brandSubtle else colors.neutralSubtle, shape)
                .border(NhaBorderWidth.borderWidth, if (accent) Color.Transparent else colors.neutralBorder, shape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            icon = icon,
            contentDescription = null,
            size = NhaSpacing.space5,
            tint = if (accent) colors.brandSubtleForeground else colors.mutedForeground,
        )
    }
}
