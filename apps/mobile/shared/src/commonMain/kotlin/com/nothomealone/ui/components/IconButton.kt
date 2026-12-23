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
 */
@Composable
fun IconButton(
    icon: DrawableResource,
    contentDescription: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val background = if (enabled && pressed) colors.accentPressed else Color.Transparent
    val content = if (enabled) colors.mutedForeground else colors.disabledForeground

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

/** Icon buttons, the last one disabled. */
@Composable
internal fun IconButtonSamples() {
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
        IconButton(Res.drawable.ic_arrow_left, stringResource(Res.string.mobile_catalogue_icon_button_back), onClick = {})
        IconButton(Res.drawable.ic_search, stringResource(Res.string.mobile_catalogue_icon_button_search), onClick = {})
        IconButton(Res.drawable.ic_ellipsis_vertical, stringResource(Res.string.mobile_catalogue_icon_button_more), onClick = {})
        IconButton(Res.drawable.ic_send, stringResource(Res.string.mobile_catalogue_icon_button_send), onClick = {}, enabled = false)
    }
}

@Preview
@Composable
private fun IconButtonPreview() {
    ComponentPreview { IconButtonSamples() }
}
