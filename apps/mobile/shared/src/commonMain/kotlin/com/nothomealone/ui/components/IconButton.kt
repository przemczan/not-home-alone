package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_arrow_left
import com.nothomealone.resources.ic_ellipsis_vertical
import com.nothomealone.resources.ic_search
import com.nothomealone.resources.ic_send
import com.nothomealone.resources.mobile_catalogue_icon_button_back
import com.nothomealone.resources.mobile_catalogue_icon_button_more
import com.nothomealone.resources.mobile_catalogue_icon_button_search
import com.nothomealone.resources.mobile_catalogue_icon_button_send
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.MinimumTouchTarget
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/**
 * An icon-only button on Unstyled Button: a 48 × 48 dp circle in the muted text colour that shades
 * while pressed. [contentDescription] is what screen readers say for it, as it has no text.
 * [filled] draws it on the Ember brand fill, for the one action of a composer such as Send.
 */
@Composable
fun IconButton(
    icon: DrawableResource,
    contentDescription: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    filled: Boolean = false,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val background =
        when {
            filled && !enabled -> colors.accentPressed
            filled && pressed -> colors.brandPressed
            filled -> colors.brand
            enabled && pressed -> colors.accentPressed
            else -> Color.Transparent
        }
    val content =
        when {
            !enabled -> colors.disabledForeground
            filled -> colors.brandForeground
            else -> colors.mutedForeground
        }

    UnstyledButton(
        onClick = onClick,
        enabled = enabled,
        role = Role.Button,
        interactionSource = interactionSource,
        modifier =
            modifier
                .size(MinimumTouchTarget)
                .nhaFocusRing(interactionSource, CircleShape)
                .clip(CircleShape)
                .background(background),
    ) {
        Icon(icon = icon, contentDescription = contentDescription, tint = content)
    }
}

/** Icon buttons as on the design's component board: plain, filled and disabled. */
@Composable
internal fun IconButtonSamples() {
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
        IconButton(Res.drawable.ic_arrow_left, stringResource(Res.string.mobile_catalogue_icon_button_back), onClick = {})
        IconButton(Res.drawable.ic_search, stringResource(Res.string.mobile_catalogue_icon_button_search), onClick = {})
        IconButton(Res.drawable.ic_ellipsis_vertical, stringResource(Res.string.mobile_catalogue_icon_button_more), onClick = {})
        IconButton(Res.drawable.ic_send, stringResource(Res.string.mobile_catalogue_icon_button_send), onClick = {}, filled = true)
        IconButton(
            Res.drawable.ic_send,
            stringResource(Res.string.mobile_catalogue_icon_button_send),
            onClick = {},
            enabled = false,
            filled = true,
        )
    }
}

@Preview
@Composable
private fun IconButtonPreview() {
    ComponentPreview { IconButtonSamples() }
}
