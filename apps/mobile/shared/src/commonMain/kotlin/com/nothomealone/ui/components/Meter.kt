package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/**
 * How much of something is reached, such as step 2 of 5: a bar as wide as the page or the panel, filled to [part] of
 * [all]. Screen readers find nothing in it, so the words beside it must say the same.
 */
@Composable
fun Meter(
    part: Int,
    all: Int,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.full)
    Box(
        modifier =
            modifier
                .padding(start = DesignLook.sidePadding, top = NhaSpacing.space1, end = DesignLook.sidePadding, bottom = NhaSpacing.space5)
                .fillMaxWidth()
                .height(NhaSpacing.space2)
                .clip(shape)
                .background(colors.secondary),
    ) {
        Box(modifier = Modifier.fillMaxWidth(part.toFloat() / all).fillMaxHeight().background(colors.primary, shape))
    }
}
