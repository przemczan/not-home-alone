package com.nothomealone.location.map

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.minimumTouchTarget
import com.nothomealone.ui.theme.tappable

/**
 * The map where no map engine runs, the JVM that runs the tests (docs/mobile-app/decisions/0010): a muted
 * area with the places' labels, the member's own dot and the markers in a row, in the part the content padding leaves,
 * so a screenshot shows the screen around the map, and the same pixels on every machine. Rings, the attribution and the
 * places' circles, but for the one a [MapFocus.Area] frames, aren't drawn, and the map never fails; a camera centred on the point or area the focus shows is reported once, at a fixed
 * scale, so a circle drawn over the map shows as on a phone. With no spots of its own, a long-press reports that centre, or
 * the member's own dot without one.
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
        onLongPress: ((LatLng) -> Unit)?,
        onMapTap: (() -> Unit)?,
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
        val pressedAt = centre ?: you?.position
        val latestOnMapTap by rememberUpdatedState(onMapTap)
        val latestOnLongPress by rememberUpdatedState(onLongPress)
        val gestures =
            Modifier.pointerInput(pressedAt) {
                detectTapGestures(
                    onLongPress = { pressedAt?.let { latestOnLongPress?.invoke(it) } },
                    onTap = { latestOnMapTap?.invoke() },
                )
            }
        val longPress =
            if (onLongPress != null && pressedAt != null) {
                Modifier.semantics {
                    onLongClick {
                        onLongPress(pressedAt)
                        true
                    }
                }
            } else {
                Modifier
            }
        Box(
            modifier =
                modifier
                    .fillMaxSize()
                    .then(gestures)
                    .then(longPress)
                    .background(NhaTheme.colors.muted)
                    .padding(contentPadding)
                    .padding(NhaSpacing.space4),
            contentAlignment = Alignment.Center,
        ) {
            if (focus is MapFocus.Area) places.firstOrNull()?.let { PlainRing(it) }
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2, Alignment.CenterHorizontally),
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
            ) {
                places.filter { it.name.isNotEmpty() }.forEach { place -> MapPlaceLabel(place) }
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

/** The circle of the one [place] a focus on an area is about. */
@Composable
private fun PlainRing(place: MapPlace) {
    Canvas(modifier = Modifier.fillMaxSize()) {
        val radius = (place.radiusMeters / PLAIN_METRES_PER_DP).dp.toPx()
        drawCircle(place.colour, radius, style = Stroke(width = NhaSpacing.space0Point5.toPx()))
    }
}

/** The plain map's scale: a place of 150 m is a circle of 75 dp. */
private const val PLAIN_METRES_PER_DP = 2.0
