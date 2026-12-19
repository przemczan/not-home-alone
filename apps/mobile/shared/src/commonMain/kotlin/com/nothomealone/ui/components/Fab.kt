package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.mobile_catalogue_fab_new_list
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/**
 * The floating action button, on Unstyled Button: a 56 dp ink square with rounded corners and a
 * raised shadow, for the one main action of a screen. Use at most one per screen.
 * [contentDescription] is what screen readers say for it, as it has no text.
 */
@Composable
fun Fab(
    icon: DrawableResource,
    contentDescription: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val shape = RoundedCornerShape(NhaRadius.lg)
    val shadows = NhaTheme.shadows.md

    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        modifier =
            modifier
                .size(NhaSpacing.space14)
                .then(shadows.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })
                .nhaFocusRing(interactionSource, shape)
                .clip(shape)
                .background(if (pressed) colors.primaryPressed else colors.primary),
    ) {
        Icon(icon = icon, contentDescription = contentDescription, tint = colors.primaryForeground)
    }
}

/** A Fab as on the design's component board. */
@Composable
internal fun FabSamples() {
    Fab(icon = Res.drawable.ic_plus, contentDescription = stringResource(Res.string.mobile_catalogue_fab_new_list), onClick = {})
}

@Preview
@Composable
private fun FabPreview() {
    ComponentPreview { FabSamples() }
}
