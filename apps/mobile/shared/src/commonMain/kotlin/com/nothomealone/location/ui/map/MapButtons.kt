package com.nothomealone.location.ui.map

import androidx.compose.foundation.BasicTooltipBox
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberBasicTooltipState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.PopupPositionProvider
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_navigation
import com.nothomealone.resources.ic_scan
import com.nothomealone.resources.location_check_in_open
import com.nothomealone.resources.location_map_controls_show_everyone
import com.nothomealone.resources.location_phone_map_your_location
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/**
 * The map's buttons, stacked at its top right, away from the sheet, so they never move (redesign B.1): "Your location",
 * which centres the map on the member's own dot, when [onYourLocation] is given as there is one, and "Show everyone".
 * Each says what it is to screen readers, and in a tooltip on a long-press.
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
                label = stringResource(Res.string.location_phone_map_your_location),
                onClick = onYourLocation,
                modifier = Modifier.testTag("location-your-location"),
            )
        }
        MapFab(
            icon = Res.drawable.ic_scan,
            label = stringResource(Res.string.location_map_controls_show_everyone),
            onClick = onShowEveryone,
            modifier = Modifier.testTag("location-show-everyone"),
        )
    }
}

/**
 * B.1's Check in: an extended floating button, 56 dp high with a 16 dp radius in the primary ink, the pin and its label,
 * just above the sheet.
 */
@Composable
internal fun CheckInFab(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val shape = RoundedCornerShape(NhaRadius.lg)
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        modifier =
            modifier
                .height(NhaSpacing.space14)
                .then(NhaTheme.shadows.lg.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })
                .nhaFocusRing(interactionSource, shape)
                .clip(shape)
                .background(if (pressed) colors.primaryPressed else colors.primary)
                .testTag("location-check-in"),
    ) {
        Row(
            modifier = Modifier.padding(start = NhaSpacing.space4, end = NhaSpacing.space5),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            // 22 dp, the design's icon in the button; no spacing token is 22.
            Icon(icon = Res.drawable.ic_map_pin, contentDescription = null, size = 22.dp, tint = colors.primaryForeground)
            Text(
                text = stringResource(Res.string.location_check_in_open),
                style = NhaTheme.typography.body,
                fontWeight = NhaFontWeight.weightSemibold,
                color = colors.primaryForeground,
                singleLine = true,
            )
        }
    }
}

/** A map button: a 44 dp round button in the card colour, with the strong border and the medium shadow, and its tooltip. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun MapFab(
    icon: DrawableResource,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val gap = with(LocalDensity.current) { NhaSpacing.space2.roundToPx() }
    BasicTooltipBox(
        positionProvider = remember(gap) { BesideOnTheLeft(gap) },
        tooltip = { Tooltip(label) },
        state = rememberBasicTooltipState(isPersistent = false),
    ) {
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
            Icon(icon = icon, contentDescription = label, size = NhaSpacing.space5, tint = colors.foreground)
        }
    }
}

/** A tooltip's look: the label on the inverted surface, as the theme's tooltips are. */
@Composable
private fun Tooltip(label: String) {
    Box(
        modifier =
            Modifier
                .background(NhaTheme.colors.inverse, RoundedCornerShape(NhaRadius.sm))
                .padding(horizontal = NhaSpacing.space2Point5, vertical = NhaSpacing.space1Point5),
    ) {
        Text(text = label, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.inverseForeground, singleLine = true)
    }
}

/** Stands the tooltip on the left of its button, centred on it, as the buttons sit at the map's right edge. */
private class BesideOnTheLeft(
    private val gap: Int,
) : PopupPositionProvider {
    override fun calculatePosition(
        anchorBounds: IntRect,
        windowSize: IntSize,
        layoutDirection: LayoutDirection,
        popupContentSize: IntSize,
    ): IntOffset =
        IntOffset(
            x = (anchorBounds.left - gap - popupContentSize.width).coerceAtLeast(0),
            y = anchorBounds.top + (anchorBounds.height - popupContentSize.height) / 2,
        )
}
