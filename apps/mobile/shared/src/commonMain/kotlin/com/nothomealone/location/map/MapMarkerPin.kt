package com.nothomealone.location.map

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import com.composeunstyled.Text
import com.nothomealone.ui.theme.NhaFontSize
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/**
 * A member's spot on the map, the same in every renderer: a dot of their colour with a white edge, which reads
 * over any basemap, and their initials. The member whose card is open is larger and ringed in their colour; a
 * stale position is faded. Only drawn: the renderer places it and makes it tappable.
 */
@Composable
fun MapMarkerPin(
    marker: MapMarker,
    modifier: Modifier = Modifier,
) {
    val ring =
        if (marker.selected) {
            Modifier
                .border(NhaSpacing.space1, marker.colour.copy(alpha = SELECTED_RING_ALPHA), CircleShape)
                .padding(NhaSpacing.space1)
        } else {
            Modifier
        }
    Box(
        modifier =
            modifier
                .alpha(if (marker.stale) STALE_ALPHA else 1f)
                .then(ring)
                .size(if (marker.selected) NhaSpacing.space10 else NhaSpacing.space8)
                .background(marker.colour, CircleShape)
                .border(NhaSpacing.space0Point5, Color.White, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = marker.initials,
            style = NhaTheme.typography.label,
            fontSize = NhaFontSize.textSm,
            fontWeight = NhaFontWeight.weightSemibold,
            color = Color.White,
            textAlign = TextAlign.Center,
            singleLine = true,
        )
    }
}

/** A stale position shows, but plainly isn't where the member is now (design 2, "Last seen"). */
private const val STALE_ALPHA = 0.5f

private const val SELECTED_RING_ALPHA = 0.35f
