package com.nothomealone.location.map

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_info
import com.nothomealone.resources.location_phone_map_credits
import com.nothomealone.resources.location_phone_map_hide_credits
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.minimumTouchTarget
import com.nothomealone.ui.theme.tappable
import org.jetbrains.compose.resources.stringResource

/**
 * The map's attribution as the app draws it at the map's lower left (location-fixes design 5), in place of the
 * renderer's own: the credit every source carries, "© OpenStreetMap", with an info button that opens the provider's
 * full [credits] above it, and closes them again.
 */
@Composable
fun MapAttribution(
    attribution: String,
    modifier: Modifier = Modifier,
    credits: @Composable () -> Unit,
) {
    var open by rememberSaveable { mutableStateOf(false) }
    val shape = RoundedCornerShape(topEnd = NhaRadius.sm)
    val toggle = stringResource(if (open) Res.string.location_phone_map_hide_credits else Res.string.location_phone_map_credits)
    val backdrop = NhaTheme.colors.card.copy(alpha = BACKDROP_ALPHA)
    val label = shortAttribution(attribution)
    Column(modifier = modifier) {
        if (open) {
            Box(modifier = Modifier.background(backdrop, shape).padding(horizontal = NhaSpacing.space2, vertical = NhaSpacing.space1)) {
                credits()
            }
        }
        // The whole line opens the credits, a target of the minimum size however small the line is drawn.
        Box(
            modifier =
                Modifier
                    .minimumTouchTarget()
                    .tappable { open = !open }
                    .clearAndSetSemantics {
                        // The credit is read with what the button does, as it is part of the button.
                        contentDescription = "$label, $toggle"
                        role = Role.Button
                    },
            contentAlignment = Alignment.BottomStart,
        ) {
            Row(
                modifier = Modifier.background(backdrop, shape).padding(horizontal = NhaSpacing.space2, vertical = NhaSpacing.space0Point5),
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = label,
                    style = NhaTheme.typography.bodySm,
                    color = NhaTheme.colors.mutedForeground,
                    singleLine = true,
                )
                Icon(
                    icon = Res.drawable.ic_info,
                    contentDescription = null,
                    size = NhaSpacing.space3Point5,
                    tint = NhaTheme.colors.mutedForeground,
                )
            }
        }
    }
}

/**
 * The credit shown before the full credits open: the OpenStreetMap link's text, which every source of the family's
 * map carries, or the whole attribution as text when it has none.
 */
internal fun shortAttribution(attribution: String): String {
    val links = LINK.findAll(attribution).map { it.groupValues[1].trim() }
    return links.lastOrNull { OPENSTREETMAP in it } ?: TAG.replace(attribution, "").trim()
}

private val LINK = Regex("<a\\b[^>]*>([^<]*)</a>")
private val TAG = Regex("<[^>]*>")
private const val OPENSTREETMAP = "OpenStreetMap"

/** The design's attribution backdrop: the card colour, a little see-through over the map. */
private const val BACKDROP_ALPHA = 0.82f
