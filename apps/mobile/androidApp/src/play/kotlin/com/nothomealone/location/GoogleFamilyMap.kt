package com.nothomealone.location

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import com.google.android.gms.maps.CameraUpdate
import com.google.android.gms.maps.CameraUpdateFactory
import com.google.android.gms.maps.model.CameraPosition
import com.google.android.gms.maps.model.JointType
import com.google.android.gms.maps.model.LatLngBounds
import com.google.android.gms.maps.model.RoundCap
import com.google.maps.android.compose.CameraMoveStartedReason
import com.google.maps.android.compose.CameraPositionState
import com.google.maps.android.compose.Circle
import com.google.maps.android.compose.GoogleMap
import com.google.maps.android.compose.MapEffect
import com.google.maps.android.compose.MapUiSettings
import com.google.maps.android.compose.MapsComposeExperimentalApi
import com.google.maps.android.compose.MarkerComposable
import com.google.maps.android.compose.Polyline
import com.google.maps.android.compose.rememberCameraPositionState
import com.google.maps.android.compose.rememberUpdatedMarkerState
import com.nothomealone.location.map.AREA_PADDING
import com.nothomealone.location.map.EVERYONE_MAX_ZOOM
import com.nothomealone.location.map.EVERYONE_PADDING
import com.nothomealone.location.map.FOCUS_ZOOM
import com.nothomealone.location.map.FamilyMapRenderer
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.Framing
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.map.MAP_LOAD_LIMIT
import com.nothomealone.location.map.MapBounds
import com.nothomealone.location.map.MapCamera
import com.nothomealone.location.map.MapFocus
import com.nothomealone.location.map.MapMarker
import com.nothomealone.location.map.MapMarkerPin
import com.nothomealone.location.map.MapPath
import com.nothomealone.location.map.MapPlace
import com.nothomealone.location.map.MapPlaceLabel
import com.nothomealone.location.map.MapYou
import com.nothomealone.location.map.MapYouDot
import com.nothomealone.location.map.bounds
import com.nothomealone.location.map.everythingShown
import com.nothomealone.location.map.freeMiddle
import com.nothomealone.location.map.movedOnScreen
import com.nothomealone.location.map.onceStill
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.dropWhile
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.roundToInt
import com.google.android.gms.maps.GoogleMap as PlatformMap
import com.google.android.gms.maps.model.LatLng as GoogleLatLng

/**
 * The family's map drawn with Google Maps, in the Play build when the admin chose it and the build has a key
 * (docs/location/maps.md#a-hosted-map): the same places, rings, path, markers and the member's own dot as MapLibre's,
 * with Google's own logo and attribution above the content padding, which the camera frames inside too. North stays up,
 * and Google's buttons stay off, as the screen has its own. Google doesn't say when its map fails, only once it loaded,
 * so one that didn't in [MAP_LOAD_LIMIT] counts as failed.
 */
object GoogleFamilyMap : FamilyMapRenderer {
    // Google draws its own map, so it needs no style of the family's.
    override val drawsFromStyle: Boolean = false

    private val uiSettings =
        MapUiSettings(
            compassEnabled = false,
            indoorLevelPickerEnabled = false,
            mapToolbarEnabled = false,
            myLocationButtonEnabled = false,
            rotationGesturesEnabled = false,
            tiltGesturesEnabled = false,
            zoomControlsEnabled = false,
        )

    @OptIn(MapsComposeExperimentalApi::class)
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
        val camera = rememberCameraPositionState()
        // A fit to bounds needs the map's size, which it has once loaded.
        var loaded by remember { mutableStateOf(false) }
        val density = LocalDensity.current
        val everything = everythingShown(markers, path)
        val padding = with(density) { EVERYONE_PADDING.roundToPx() }
        val areaPadding = with(density) { AREA_PADDING.roundToPx() }
        val framing = remember { Framing() }
        val margins = remember(density) { MapMargins(density.density) }
        val still by rememberUpdatedState(NhaTheme.reducedMotion)
        val latestFocus by rememberUpdatedState(focus)
        val latestEverything by rememberUpdatedState(everything)
        val latestCovered by rememberUpdatedState(contentPadding)
        val latestOnCameraMove by rememberUpdatedState(onCameraMove)
        WatchForFailure(isLoaded = { loaded }, onLoadFailed)

        GoogleMap(
            modifier = modifier,
            cameraPositionState = camera,
            // Without contentPadding for what is covered, which moves the map as the panel changes: MapMargins sets it.
            uiSettings = uiSettings,
            onMapLoaded = { loaded = true },
            onMapClick = onMapTap?.let { { _ -> it() } },
            onMapLongClick = onLongPress?.let { { at -> it(LatLng(at.latitude, at.longitude)) } },
        ) {
            // The logo follows the panel, but never in the middle of a move of the camera, which it would end.
            MapEffect(margins) { map ->
                snapshotFlow { latestCovered to camera.isMoving }.collect { (covered, moving) ->
                    if (!moving) margins.set(map, covered)
                }
            }
            // Framed only when what the member asked to see changes, so neither a panel, a marker that vanishes for a
            // while nor a new position moves the map.
            val nothingToShow = focus is MapFocus.Everything && everything == null
            MapEffect(loaded, focus.intent, nothingToShow) { map ->
                val intent = latestFocus.intent
                if (!loaded || nothingToShow || !framing.isDue(intent)) return@MapEffect
                while (true) {
                    try {
                        val again = framing.framed
                        margins.set(map, if (again) onceStill { latestCovered } else latestCovered)
                        // Asked for once, also when a hand on the map or a marker that vanishes cuts the move short.
                        if (again) framing.show(intent)
                        camera.frame(latestFocus, latestEverything, areaPadding, padding, animate = again && !still)
                        framing.show(intent)
                        return@MapEffect
                    } catch (moved: CancellationException) {
                        // Google ends a move as a cancellation when another one cuts it short, such as the panel's: until
                        // something was framed, frame again, or the camera stays at 0,0.
                        ensureActive()
                        if (framing.framed) throw moved
                        delay(REFRAME_DELAY_MS)
                    }
                }
            }
            // Once framed or moved by the member: never the map's own first view at 0,0, which is no spot anyone chose.
            if (onCameraMove != null) {
                MapEffect(margins, loaded) { map ->
                    if (!loaded) return@MapEffect
                    snapshotFlow {
                        val chosen = framing.framed || camera.cameraMoveStartedReason == CameraMoveStartedReason.GESTURE
                        CameraNow(camera.position, latestCovered, margins.middle, chosen)
                    }.dropWhile { !it.chosen }
                        .collect { now ->
                            // Read from the map: a new padding changes its target without a move to hear of.
                            val spot = margins.spotInTheMiddle(map.cameraPosition, now.covered)
                            latestOnCameraMove?.invoke(MapCamera(spot, metresPerDp(spot.latitude, map.cameraPosition.zoom)))
                        }
                }
            }
            places.forEach { place ->
                Circle(
                    center = place.centre.google(),
                    radius = place.radiusMeters,
                    fillColor = place.colour.copy(alpha = PLACE_FILL_OPACITY),
                    strokeColor = place.colour.copy(alpha = PLACE_STROKE_OPACITY),
                    strokeWidth = with(density) { 2.dp.toPx() },
                )
            }
            if (path != null && path.points.size > 1) {
                Polyline(
                    points = path.points.map { it.google() },
                    color = path.colour.copy(alpha = PATH_OPACITY),
                    width = with(density) { 4.dp.toPx() },
                    startCap = RoundCap(),
                    endCap = RoundCap(),
                    jointType = JointType.ROUND,
                )
            }
            markers.forEach { marker ->
                Circle(
                    center = marker.position.google(),
                    radius = marker.accuracyMeters,
                    fillColor = marker.colour.copy(alpha = RING_FILL_OPACITY),
                    strokeColor = marker.colour.copy(alpha = RING_STROKE_OPACITY),
                    strokeWidth = with(density) { 1.dp.toPx() },
                )
            }
            // Each named place's label stands on the top of its circle, its lower edge there.
            places.filter { it.name.isNotEmpty() }.forEach { place ->
                MarkerComposable(
                    place.id,
                    place.name,
                    place.icon,
                    state = rememberUpdatedMarkerState(place.labelPosition.google()),
                    anchor = Offset(0.5f, 1f),
                    contentDescription = place.name,
                    // Only a label: a tap on it is one on the map, not Google's own, which centres the map on it.
                    onClick = {
                        onMapTap?.invoke()
                        true
                    },
                ) {
                    MapPlaceLabel(place, modifier = Modifier.padding(bottom = 4.dp))
                }
            }
            if (you != null) {
                Circle(
                    center = you.position.google(),
                    radius = you.accuracyMeters,
                    fillColor = you.colour.copy(alpha = RING_FILL_OPACITY),
                    strokeColor = you.colour.copy(alpha = RING_STROKE_OPACITY),
                    strokeWidth = with(density) { 1.dp.toPx() },
                )
                MarkerComposable(
                    you,
                    state = rememberUpdatedMarkerState(you.position.google()),
                    anchor = Offset(0.5f, 0.5f),
                    contentDescription = you.label,
                    onClick = {
                        onMarkerClick(you.id)
                        true
                    },
                ) {
                    MapYouDot(you)
                }
            }
            markers.forEach { marker ->
                MarkerComposable(
                    marker,
                    state = rememberUpdatedMarkerState(marker.position.google()),
                    anchor = Offset(0.5f, 0.5f),
                    contentDescription = marker.label,
                    // The member whose card is open is drawn over the others.
                    zIndex = if (marker.selected) 1f else 0f,
                    onClick = {
                        onMarkerClick(marker.id)
                        true
                    },
                ) {
                    MapMarkerPin(marker)
                }
            }
        }
    }

    /** Tells [onLoadFailed] when the map isn't there in time while the app is on the screen. */
    @Composable
    private fun WatchForFailure(
        isLoaded: () -> Boolean,
        onLoadFailed: () -> Unit,
    ) {
        val lifecycle = LocalLifecycleOwner.current.lifecycle
        val latestOnLoadFailed by rememberUpdatedState(onLoadFailed)
        LaunchedEffect(lifecycle) {
            lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
                delay(MAP_LOAD_LIMIT)
                if (!isLoaded()) latestOnLoadFailed()
            }
        }
    }

    /** Moves the camera to what [focus] shows, in the part the map's padding leaves. */
    private suspend fun CameraPositionState.frame(
        focus: MapFocus,
        everything: MapBounds?,
        areaPaddingPx: Int,
        everyonePaddingPx: Int,
        animate: Boolean,
    ) {
        when {
            focus is MapFocus.On -> showAt(focus.position, FOCUS_ZOOM, animate)
            focus is MapFocus.Area -> fit(focus.bounds(), areaPaddingPx, FOCUS_ZOOM, animate)
            everything == null -> Unit
            everything.isPoint -> showAt(everything.centre, EVERYONE_MAX_ZOOM, animate)
            else -> fit(everything, everyonePaddingPx, EVERYONE_MAX_ZOOM, animate)
        }
    }

    private suspend fun CameraPositionState.showAt(
        position: LatLng,
        zoom: Double,
        animate: Boolean,
    ) {
        show(CameraUpdateFactory.newLatLngZoom(position.google(), zoom.toFloat()), animate)
    }

    private suspend fun CameraPositionState.fit(
        bounds: MapBounds,
        paddingPx: Int,
        maxZoom: Double,
        animate: Boolean,
    ) {
        try {
            show(CameraUpdateFactory.newLatLngBounds(bounds.google(), paddingPx), animate)
        } catch (error: IllegalStateException) {
            // Google throws where the panel and the keyboard leave no room for the bounds. A cancellation is one too.
            if (error is CancellationException) throw error
            showAt(bounds.centre, maxZoom, animate)
            return
        }
        // Google has no zoom limit for a fit: a few members close together are shown as one would be.
        if (position.zoom > maxZoom) show(CameraUpdateFactory.zoomTo(maxZoom.toFloat()), animate)
    }

    /** Moves the camera, easing if [animate], else jumping (the shortest duration Google takes). */
    private suspend fun CameraPositionState.show(
        update: CameraUpdate,
        animate: Boolean,
    ) {
        if (animate) animate(update) else animate(update, durationMs = 1)
    }
}

/**
 * The padding set on Google's map, which keeps its logo clear of the panel and frames the camera above it. Google's
 * camera stands in the middle of what the padding leaves, so a new padding alone would move the map: the camera is
 * moved back with it, in the same turn, and the map stays where it was.
 */
private class MapMargins(
    private val density: Float,
) {
    /** The middle of the part the padding set now leaves, from the map's own middle. */
    var middle by mutableStateOf(DpOffset.Zero)
        private set

    private var set = PaddingValues.Absolute()

    fun set(
        map: PlatformMap,
        covered: PaddingValues,
    ) {
        // In whole pixels, as Google takes it.
        val left = pixels(covered.calculateLeftPadding(LayoutDirection.Ltr))
        val top = pixels(covered.calculateTopPadding())
        val right = pixels(covered.calculateRightPadding(LayoutDirection.Ltr))
        val bottom = pixels(covered.calculateBottomPadding())
        val next = PaddingValues.Absolute(dp(left), dp(top), dp(right), dp(bottom))
        if (next == set) return
        val before = map.cameraPosition
        val target = spotInTheMiddle(before, next)
        map.setPadding(left, top, right, bottom)
        map.moveCamera(CameraUpdateFactory.newLatLngZoom(target.google(), before.zoom))
        set = next
        middle = freeMiddle(next)
    }

    /** The spot in the middle of what [covered] leaves, with the camera [at] in the middle of what the padding set now does. */
    fun spotInTheMiddle(
        at: CameraPosition,
        covered: PaddingValues,
    ): LatLng = LatLng(at.target.latitude, at.target.longitude).movedOnScreen(freeMiddle(covered) - middle, worldWidth(at.zoom))

    private fun pixels(size: Dp): Int = (size.value * density).roundToInt()

    private fun dp(pixels: Int): Dp = (pixels / density).dp
}

/** What the spot under a pin depends on: a change of any tells it again. */
private data class CameraNow(
    val position: CameraPosition,
    val covered: PaddingValues,
    val middle: DpOffset,
    val chosen: Boolean,
)

private fun LatLng.google() = GoogleLatLng(latitude, longitude)

/** How wide the world is at [zoom], in dp. */
private fun worldWidth(zoom: Float): Double = WORLD_WIDTH * 2.0.pow(zoom.toDouble())

/** How many metres a dp spans at [latitude] and [zoom], on Google's 256 dp world. */
private fun metresPerDp(
    latitude: Double,
    zoom: Float,
): Double = EQUATOR_METRES * cos(Math.toRadians(latitude)) / worldWidth(zoom)

/** The Earth's circumference, and how wide Google draws it at zoom 0, in dp. */
private const val EQUATOR_METRES = 40_075_016.686
private const val WORLD_WIDTH = 256

/** A breath before framing again on a map whose first move was cut short, so a map moving on and on never spins. */
private const val REFRAME_DELAY_MS = 100L

private fun MapBounds.google() = LatLngBounds(GoogleLatLng(south, west), GoogleLatLng(north, east))

private const val PATH_OPACITY = 0.85f
private const val RING_FILL_OPACITY = 0.12f
private const val RING_STROKE_OPACITY = 0.5f
private const val PLACE_FILL_OPACITY = 0.14f
private const val PLACE_STROKE_OPACITY = 0.8f
