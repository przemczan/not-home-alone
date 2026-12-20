package com.nothomealone.location.ui.map

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_navigation
import com.nothomealone.resources.ic_scan
import com.nothomealone.resources.location_map_controls_show_everyone
import com.nothomealone.resources.location_phone_map_your_location
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/**
 * The map's buttons, stacked on its right just above the sheet (location-fixes design 1.1): "Your location", which
 * centres the map on the member's own dot, when [onYourLocation] is given as there is one, and "Show everyone".
 */
@Composable
internal fun MapButtons(
    onYourLocation: (() -> Unit)?,
    onShowEveryone: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5)) {
        if (onYourLocation != null) {
            MapFab(
                icon = Res.drawable.ic_navigation,
                contentDescription = stringResource(Res.string.location_phone_map_your_location),
                onClick = onYourLocation,
                modifier = Modifier.testTag("location-your-location"),
            )
        }
        MapFab(
            icon = Res.drawable.ic_scan,
            contentDescription = stringResource(Res.string.location_map_controls_show_everyone),
            onClick = onShowEveryone,
            modifier = Modifier.testTag("location-show-everyone"),
        )
    }
}

/** A map button: a 44 dp round button in the card colour, with the strong border and the medium shadow. */
@Composable
private fun MapFab(
    icon: DrawableResource,
    contentDescription: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        modifier =
            modifier
                // 44 dp, the design's map button; no spacing token is 44.
                .size(44.dp)
                .then(NhaTheme.shadows.md.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(CircleShape, shadow) })
                .nhaFocusRing(interactionSource, CircleShape)
                .clip(CircleShape)
                .background(if (pressed) colors.accentPressed else colors.card)
                .border(NhaBorderWidth.borderWidth, colors.borderStrong, CircleShape),
    ) {
        Icon(icon = icon, contentDescription = contentDescription, size = NhaSpacing.space5, tint = colors.foreground)
    }
}
