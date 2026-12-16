package com.nothomealone.ui.components

import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import com.composeunstyled.LocalContentColor
import com.composeunstyled.UnstyledIcon
import com.nothomealone.ui.theme.NhaSpacing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.painterResource

/**
 * A Lucide icon of `composeResources/drawable` (`Res.drawable.ic_*`), tinted with the content colour.
 * [contentDescription] is null for an icon beside a text that already says what it means.
 */
@Composable
fun Icon(
    icon: DrawableResource,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    size: Dp = NhaSpacing.space6,
    tint: Color = LocalContentColor.current,
) {
    UnstyledIcon(
        painter = painterResource(icon),
        contentDescription = contentDescription,
        modifier = modifier.size(size),
        tint = tint,
    )
}
