package com.nothomealone.location.map

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.dropShadow
import com.composeunstyled.Text
import com.nothomealone.location.places.drawable
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/**
 * A place's label on the map (docs/location/design/redesign.html B.4), the same in every renderer: a pill of the card
 * colour with the place's icon in a small circle of the info tint, and its name, which reads over any basemap. Only
 * drawn: the renderer stands it on the top of the place's circle ([MapPlace.labelPosition]), its lower edge there.
 */
@Composable
fun MapPlaceLabel(
    place: MapPlace,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    Row(
        modifier =
            modifier
                .then(NhaTheme.shadows.xs.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(CircleShape, shadow) })
                .heightIn(min = NhaSpacing.space7)
                .background(colors.card, CircleShape)
                .border(NhaBorderWidth.borderWidth, colors.border, CircleShape)
                .padding(start = NhaSpacing.space1Point5, end = NhaSpacing.space2Point5),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier.size(NhaSpacing.space4Point5).background(colors.infoSubtle, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon = place.icon.drawable, contentDescription = null, size = NhaSpacing.space3Point5, tint = colors.infoForeground)
        }
        Text(
            text = place.name,
            style = NhaTheme.typography.label,
            fontWeight = NhaFontWeight.weightMedium,
            color = colors.foreground,
            singleLine = true,
        )
    }
}
