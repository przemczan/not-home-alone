package com.nothomealone.store

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.layout.layout
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.nothomealone.location.map.FamilyMapRenderer
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.map.MapCamera
import com.nothomealone.location.map.MapFocus
import com.nothomealone.location.map.MapMarker
import com.nothomealone.location.map.MapMarkerPin
import com.nothomealone.location.map.MapPath
import com.nothomealone.location.map.MapPlace
import com.nothomealone.location.map.MapPlaceLabel
import com.nothomealone.location.map.MapYou
import com.nothomealone.location.map.MapYouDot
import com.nothomealone.location.map.freeMiddle
import com.nothomealone.store.MadeUpTown.Street
import com.nothomealone.store.MadeUpTown.StreetKind
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlin.math.atan2

/**
 * [MadeUpTown] as the family's map, for the store's screenshot of it, as no map engine runs on the JVM: drawn in the
 * colours and line widths the family's map file has close up (`@protomaps/basemaps`, its light flavour), under the
 * app's own dots, labels and rings, placed and coloured as MapLibreFamilyMap does. It shows no attribution, as
 * nobody's map data is on it.
 */
internal object MadeUpTownMap : FamilyMapRenderer {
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
        BoxWithConstraints(modifier) {
            val middle = freeMiddle(contentPadding)
            val camera = Camera(x = maxWidth / 2 + middle.x, y = maxHeight / 2 + middle.y)
            val texts = rememberTextMeasurer()
            val nameStyle = NhaTheme.typography.bodySm.copy(fontSize = 12.sp)
            Canvas(Modifier.fillMaxSize()) {
                drawTown(camera)
                drawNames(camera, texts, nameStyle)
                places.forEach {
                    drawRing(
                        camera,
                        it.centre,
                        it.radiusMeters,
                        it.colour,
                        PLACE_FILL,
                        PLACE_STROKE,
                        NhaSpacing.space0Point5,
                    )
                }
                markers.forEach { drawRing(camera, it.position, it.accuracyMeters, it.colour, RING_FILL, RING_STROKE, NhaSpacing.spacePx) }
                you?.let { drawRing(camera, it.position, it.accuracyMeters, it.colour, RING_FILL, RING_STROKE, NhaSpacing.spacePx) }
            }
            places.forEach { place ->
                At(camera, place.labelPosition, Alignment.BottomCenter) {
                    MapPlaceLabel(place, Modifier.padding(bottom = NhaSpacing.space1))
                }
            }
            you?.let { At(camera, it.position) { MapYouDot(it) } }
            markers.forEach { At(camera, it.position) { MapMarkerPin(it) } }
        }
    }
}

/** Where on the screen the middle of what is shown stands: [x] and [y] from the map's top left corner. */
private class Camera(
    val x: Dp,
    val y: Dp,
) {
    fun xOf(spot: Offset): Dp = x + ((spot.x - MIDDLE.x) / METRES_PER_DP).dp

    fun yOf(spot: Offset): Dp = y + ((spot.y - MIDDLE.y) / METRES_PER_DP).dp
}

/** Puts [content] with its [anchor] at [position]. */
@Composable
private fun BoxScope.At(
    camera: Camera,
    position: LatLng,
    anchor: Alignment = Alignment.Center,
    content: @Composable () -> Unit,
) {
    val spot = MadeUpTown.spot(position)
    Box(
        modifier =
            Modifier.align(Alignment.TopStart).layout { measurable, _ ->
                val placeable = measurable.measure(Constraints())
                layout(0, 0) {
                    val up = if (anchor == Alignment.BottomCenter) placeable.height else placeable.height / 2
                    placeable.place(camera.xOf(spot).roundToPx() - placeable.width / 2, camera.yOf(spot).roundToPx() - up)
                }
            },
    ) { content() }
}

private fun DrawScope.at(
    camera: Camera,
    spot: Offset,
) = Offset(camera.xOf(spot).toPx(), camera.yOf(spot).toPx())

private fun DrawScope.shape(
    camera: Camera,
    corners: List<Offset>,
) = Path().apply {
    val spots = corners.map { at(camera, it) }
    moveTo(spots.first().x, spots.first().y)
    spots.drop(1).forEach { lineTo(it.x, it.y) }
    close()
}

/** A line through [points] that bends softly at each, as streets and rivers do. */
private fun DrawScope.curve(
    camera: Camera,
    points: List<Offset>,
    closed: Boolean = false,
) = Path().apply {
    val spots = points.map { at(camera, it) }

    fun spot(index: Int) = if (closed) spots[index.mod(spots.size)] else spots[index.coerceIn(spots.indices)]
    moveTo(spots.first().x, spots.first().y)
    repeat(if (closed) spots.size else spots.size - 1) { index ->
        val from = spot(index)
        val to = spot(index + 1)
        val leaving = from + (to - spot(index - 1)) * BEND
        val arriving = to - (spot(index + 2) - from) * BEND
        cubicTo(leaving.x, leaving.y, arriving.x, arriving.y, to.x, to.y)
    }
    if (closed) close()
}

private fun DrawScope.drawTown(camera: Camera) {
    drawRect(MapColours.earth)
    drawPath(shape(camera, MadeUpTown.schoolGrounds), MapColours.school)
    drawPath(shape(camera, MadeUpTown.square), MapColours.pedestrian)
    drawPath(shape(camera, MadeUpTown.park), MapColours.park)
    drawPath(curve(camera, MadeUpTown.pond, closed = true), MapColours.water)
    drawPath(curve(camera, MadeUpTown.river), MapColours.water, style = line((MadeUpTown.RIVER_WIDTH / METRES_PER_DP).dp))
    (MadeUpTown.houses.map { it.corners } + MadeUpTown.bigBuildings).forEach { drawPath(shape(camera, it), MapColours.building) }
    // Every casing under every street, so crossings are open.
    val streets = MadeUpTown.streets.map { it to curve(camera, it.points) }
    streets.forEach { (street, way) ->
        if (street.kind != StreetKind.Path) drawPath(way, MapColours.casing, style = line(street.kind.width + CASING * 2))
    }
    streets.forEach { (street, way) ->
        drawPath(way, if (street.kind == StreetKind.Path) MapColours.path else MapColours.street, style = line(street.kind.width))
    }
}

private fun DrawScope.line(width: Dp) = Stroke(width.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)

private val StreetKind.width: Dp
    get() =
        when (this) {
            StreetKind.Major -> 5.dp
            StreetKind.Minor -> 3.dp
            StreetKind.Path -> 1.dp
        }

private fun DrawScope.drawNames(
    camera: Camera,
    texts: TextMeasurer,
    style: TextStyle,
) {
    MadeUpTown.streets.forEach { street ->
        if (street.name != null) {
            street.nameAt.forEach { share ->
                val (spot, angle) = street.along(share)
                drawName(texts, street.name, at(camera, spot), angle, style.copy(color = MapColours.streetName), Color.White)
            }
        }
    }
    val squareStyle = style.copy(color = MapColours.streetName, fontSize = 11.sp, lineHeight = 13.sp, textAlign = TextAlign.Center)
    drawName(texts, MadeUpTown.SQUARE_NAME, at(camera, MadeUpTown.squareNameAt), 0f, squareStyle, Color.White)
    drawName(texts, MadeUpTown.PARK_NAME, at(camera, MadeUpTown.parkNameAt), 0f, style.copy(color = MapColours.parkName), Color.White)
    val (river, flow) = Street(null, StreetKind.Path, MadeUpTown.river).along(RIVER_NAME_AT)
    val riverStyle = style.copy(color = MapColours.waterName, fontStyle = FontStyle.Italic)
    drawName(texts, MadeUpTown.RIVER_NAME, at(camera, river), flow, riverStyle, MapColours.water)
}

/** The spot at [share] of the street's length, and the street's angle there, turned so a name on it is never upside down. */
private fun Street.along(share: Float): Pair<Offset, Float> {
    val parts = points.zipWithNext()
    val lengths = parts.map { (from, to) -> (to - from).getDistance() }
    val ends = lengths.runningReduce(Float::plus)
    val distance = ends.last() * share
    val index = ends.indexOfFirst { it >= distance }
    val (from, to) = parts[index]
    val way = to - from
    val spot = to - way * ((ends[index] - distance) / lengths[index])
    val angle = Math.toDegrees(atan2(way.y, way.x).toDouble()).toFloat()
    return spot to if (angle > 90f || angle <= -90f) angle - 180f else angle
}

private fun DrawScope.drawName(
    texts: TextMeasurer,
    name: String,
    centre: Offset,
    angle: Float,
    style: TextStyle,
    halo: Color,
) {
    val text = texts.measure(name, style)
    val topLeft = centre - Offset(text.size.width / 2f, text.size.height / 2f)
    rotate(angle, centre) {
        drawText(text, color = halo, topLeft = topLeft, drawStyle = line(2.dp))
        drawText(text, topLeft = topLeft)
    }
}

private fun DrawScope.drawRing(
    camera: Camera,
    centre: LatLng,
    radiusMeters: Double,
    colour: Color,
    fill: Float,
    stroke: Float,
    width: Dp,
) {
    val radius = (radiusMeters / METRES_PER_DP).dp.toPx()
    val spot = at(camera, MadeUpTown.spot(centre))
    drawCircle(colour.copy(alpha = fill), radius, spot)
    drawCircle(colour.copy(alpha = stroke), radius, spot, style = Stroke(width.toPx()))
}

/** The basemap's own colours, not the app's tokens. */
private object MapColours {
    val earth = Color(0xFFE2DFDA)
    val park = Color(0xFF9CD3B4)
    val school = Color(0xFFE4DED7)
    val pedestrian = Color(0xFFE3E0D4)
    val water = Color(0xFF80DEEA)
    val building = Color(0x80CCCCCC)
    val casing = Color(0xFFE0E0E0)
    val street = Color.White
    val path = Color(0xFFEBEBEB)
    val streetName = Color(0xFF91888B)
    val parkName = Color(0xFF4C8A68)
    val waterName = Color(0xFF728DD4)
}

/** The spot of the town in the middle of what the panel leaves free. */
private val MIDDLE = Offset(4f, -62f)

/** Close to zoom 15, the closest the app shows everyone at. */
private const val METRES_PER_DP = 1.6f
private const val BEND = 1f / 6
private const val RIVER_NAME_AT = 0.52f
private val CASING = 1.dp

// As MapLibreFamilyMap's layers.
private const val PLACE_FILL = 0.14f
private const val PLACE_STROKE = 0.8f
private const val RING_FILL = 0.12f
private const val RING_STROKE = 0.5f
