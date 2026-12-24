package com.nothomealone.location.map

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.LayoutDirection
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.first
import kotlin.math.PI
import kotlin.math.atan
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.tan
import kotlin.time.Duration.Companion.milliseconds

/** Zoomed in this far, at most, to show everyone when they are one spot or a few close together, as the web does. */
const val EVERYONE_MAX_ZOOM: Double = 15.0

/** The zoom [MapFocus.On] shows its point at: a street or two around it. */
const val FOCUS_ZOOM: Double = 16.0

/** Room kept around everyone shown, for the markers drawn over their spots and the map's corners. */
val EVERYONE_PADDING: Dp = NhaSpacing.space16

/** Room kept around a place's circle ([MapFocus.Area]): the map showing it may be small. */
val AREA_PADDING: Dp = NhaSpacing.space4

/**
 * What a renderer's camera was moved to show last, by its [MapFocus.intent]. The camera moves once for each thing asked
 * for, so neither a panel over the map nor markers that vanish and come back move it.
 */
@Stable
class Framing {
    private var shown: Any? by mutableStateOf(null)

    /** Whether the camera was moved once already, so later moves ease and its position is one to report. */
    val framed: Boolean get() = shown != null

    fun isDue(intent: Any): Boolean = intent != shown

    fun show(intent: Any) {
        shown = intent
    }
}

/**
 * What is [covered] once it stands still: what the member asked to see is often chosen in a panel, and the resting panel
 * still rises after that one closed.
 */
@OptIn(FlowPreview::class)
suspend fun onceStill(covered: () -> PaddingValues): PaddingValues = snapshotFlow(covered).debounce(COVERED_STILL_FOR).first()

/** How far the middle of the part [covered] leaves free is from the middle of the whole map. */
fun freeMiddle(covered: PaddingValues): DpOffset =
    DpOffset(
        x = (covered.calculateLeftPadding(LayoutDirection.Ltr) - covered.calculateRightPadding(LayoutDirection.Ltr)) / 2,
        y = (covered.calculateTopPadding() - covered.calculateBottomPadding()) / 2,
    )

/** The spot shown [by] away from this one, on a map with north up whose whole world is [worldWidth] dp wide. */
fun LatLng.movedOnScreen(
    by: DpOffset,
    worldWidth: Double,
): LatLng {
    val dpPerRadian = worldWidth / (2 * PI)
    val mercator = ln(tan(PI / 4 + latitude * RADIANS_PER_DEGREE / 2)) - by.y.value / dpPerRadian
    return LatLng(
        latitude = (2 * atan(exp(mercator)) - PI / 2) / RADIANS_PER_DEGREE,
        longitude = longitude + by.x.value / dpPerRadian / RADIANS_PER_DEGREE,
    )
}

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

/** The box around the circle [MapFocus.Area] frames. */
fun MapFocus.Area.bounds(): MapBounds {
    val latitudeSpan = radiusMeters / METRES_PER_DEGREE
    val longitudeSpan = radiusMeters / (METRES_PER_DEGREE * cos(centre.latitude * RADIANS_PER_DEGREE)).coerceAtLeast(1.0)
    return MapBounds(
        south = centre.latitude - latitudeSpan,
        west = centre.longitude - longitudeSpan,
        north = centre.latitude + latitudeSpan,
        east = centre.longitude + longitudeSpan,
    )
}

/** Longer than a few frames, so a panel on its way is not taken for one that stands still. */
private val COVERED_STILL_FOR = 80.milliseconds

/** About how many metres a degree of latitude spans. */
private const val METRES_PER_DEGREE = 111_320.0
private const val RADIANS_PER_DEGREE = PI / 180
