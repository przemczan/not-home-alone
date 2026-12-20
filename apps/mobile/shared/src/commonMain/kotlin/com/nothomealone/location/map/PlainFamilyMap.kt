package com.nothomealone.location.map

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.minimumTouchTarget
import com.nothomealone.ui.theme.tappable

/**
 * The map where no map engine runs, the JVM that runs the tests (docs/mobile-app/decisions/0010): a muted
 * area with the member's own dot and the markers in a row, in the part the content padding leaves, so a screenshot
 * shows the screen around the map, and the same pixels on every machine. Places, rings and the attribution aren't
 * drawn, and the map never fails; a camera centred on the point or area the focus shows is reported once, at a fixed
 * scale, so a circle drawn over the map shows as on a phone.
 */
object PlainFamilyMap : FamilyMapRenderer {
    @Composable
    override fun Draw(
        spec: FamilyMapSpec,
        markers: List<MapMarker>,
        you: MapYou?,
        path: MapPath?,
        focus: MapFocus,
        onMarkerClick: (markerId: String) -> Unit,
        places: List<MapPlace>,
        onCameraMove: ((MapCamera) -> Unit)?,
        contentPadding: PaddingValues,
        onLoadFailed: () -> Unit,
        modifier: Modifier,
    ) {
        val centre =
            when (focus) {
                is MapFocus.On -> focus.position
                is MapFocus.Area -> focus.centre
                is MapFocus.Everything -> null
            }
        LaunchedEffect(centre, onCameraMove) {
            if (centre != null) onCameraMove?.invoke(MapCamera(centre, PLAIN_METRES_PER_DP))
        }
        Box(
            modifier =
                modifier
                    .fillMaxSize()
                    .background(NhaTheme.colors.muted)
                    .padding(contentPadding)
                    .padding(NhaSpacing.space4),
            contentAlignment = Alignment.Center,
        ) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2, Alignment.CenterHorizontally),
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
            ) {
                if (you != null) {
                    Box(modifier = Modifier.minimumTouchTarget().tappable { onMarkerClick(you.id) }, contentAlignment = Alignment.Center) {
                        MapYouDot(you)
                    }
                }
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

/** The plain map's scale: a place of 150 m is a circle of 75 dp. */
private const val PLAIN_METRES_PER_DP = 2.0
