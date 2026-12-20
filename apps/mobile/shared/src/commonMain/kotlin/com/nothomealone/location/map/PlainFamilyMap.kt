package com.nothomealone.location.map

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.minimumTouchTarget
import com.nothomealone.ui.theme.tappable

/**
 * The map where no map engine runs, the JVM that runs the tests (docs/mobile-app/decisions/0010): a muted
 * area with the markers in a row, so a screenshot shows the screen around the map, and the same pixels on
 * every machine.
 */
object PlainFamilyMap : FamilyMapRenderer {
    @Composable
    override fun Draw(
        spec: FamilyMapSpec,
        markers: List<MapMarker>,
        path: MapPath?,
        focus: MapFocus,
        onMarkerClick: (markerId: String) -> Unit,
        modifier: Modifier,
    ) {
        Box(
            modifier = modifier.fillMaxSize().background(NhaTheme.colors.muted).padding(NhaSpacing.space4),
            contentAlignment = Alignment.Center,
        ) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2, Alignment.CenterHorizontally),
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
            ) {
                markers.forEach { marker ->
                    Box(
                        modifier = Modifier.minimumTouchTarget().tappable { onMarkerClick(marker.id) },
                        contentAlignment = Alignment.Center,
                    ) {
                        MapMarkerPin(marker)
                    }
                }
            }
        }
    }
}
