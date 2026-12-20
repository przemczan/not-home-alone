package com.nothomealone.location.map

import androidx.compose.ui.unit.Dp
import com.nothomealone.ui.theme.NhaSpacing

/** Zoomed in this far, at most, to show everyone when they are one spot or a few close together, as the web does. */
const val EVERYONE_MAX_ZOOM: Double = 15.0

/** The zoom [MapFocus.On] shows its point at: a street or two around it. */
const val FOCUS_ZOOM: Double = 16.0

/** Room kept around everyone shown, for the markers drawn over their spots and the map's corners. */
val EVERYONE_PADDING: Dp = NhaSpacing.space16

/** The box around every point the map shows, in degrees. */
data class MapBounds(
    val south: Double,
    val west: Double,
    val north: Double,
    val east: Double,
) {
    /** Every point at one spot, which a fit can't frame, so it is centred at [EVERYONE_MAX_ZOOM] instead. */
    val isPoint: Boolean get() = south == north && west == east

    val centre: LatLng get() = LatLng((south + north) / 2, (west + east) / 2)
}

/** The bounds of every marker and the path's points, which [MapFocus.Everything] frames; null when there are none. */
fun everythingShown(
    markers: List<MapMarker>,
    path: MapPath?,
): MapBounds? {
    val points = markers.map { it.position } + path?.points.orEmpty()
    if (points.isEmpty()) return null
    return MapBounds(
        south = points.minOf { it.latitude },
        west = points.minOf { it.longitude },
        north = points.maxOf { it.latitude },
        east = points.maxOf { it.longitude },
    )
}
