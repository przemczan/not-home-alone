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
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import com.google.android.gms.maps.CameraUpdate
import com.google.android.gms.maps.CameraUpdateFactory
import com.google.android.gms.maps.model.JointType
import com.google.android.gms.maps.model.LatLngBounds
import com.google.android.gms.maps.model.RoundCap
import com.google.maps.android.compose.CameraMoveStartedReason
import com.google.maps.android.compose.CameraPositionState
import com.google.maps.android.compose.Circle
import com.google.maps.android.compose.GoogleMap
import com.google.maps.android.compose.MapUiSettings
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
import com.nothomealone.location.map.KeepShown
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.map.MapBounds
import com.nothomealone.location.map.MapCamera
import com.nothomealone.location.map.MapFocus
import com.nothomealone.location.map.MapMarker
import com.nothomealone.location.map.MapMarkerPin
import com.nothomealone.location.map.MapPath
import com.nothomealone.location.map.MapPlace
import com.nothomealone.location.map.MapPlaceLabel
import com.nothomealone.location.map.MapView
import com.nothomealone.location.map.MapYou
import com.nothomealone.location.map.MapYouDot
import com.nothomealone.location.map.ShownPart
import com.nothomealone.location.map.bounds
import com.nothomealone.location.map.everythingShown
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.dropWhile
import kotlinx.coroutines.sync.withLock
import kotlin.math.cos
import kotlin.math.pow
import com.google.android.gms.maps.model.LatLng as GoogleLatLng

/**
 * The family's map drawn with Google Maps, in the Play build when the admin chose it and the build has a key
 * (docs/location/maps.md#a-hosted-map): the same places, rings, path, markers and the member's own dot as MapLibre's,
 * with Google's own logo and attribution above the content padding, which the camera frames inside too. North stays up,
 * and Google's buttons stay off, as the screen has its own. Google draws its own map, so it never fails to load one.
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
        val framed = remember { FramedOnce() }
        val shown = remember { ShownPart() }
        var size by remember { mutableStateOf(DpSize.Zero) }
        val still by rememberUpdatedState(NhaTheme.reducedMotion)
        val latestFocus by rememberUpdatedState(focus)
        val latestEverything by rememberUpdatedState(everything)
        // Framed again only when what the member asked to see changes, never as positions move, so their panning stays.
        LaunchedEffect(loaded, focus.intent, everything == null) {
            if (!loaded) return@LaunchedEffect
            shown.moving.withLock {
                val animate = framed.value && !still
                val focusNow = latestFocus
                val everythingNow = latestEverything
                when {
                    focusNow is MapFocus.On -> camera.showAt(focusNow.position, FOCUS_ZOOM, animate)
                    focusNow is MapFocus.Area -> camera.fit(focusNow.bounds(), areaPadding, FOCUS_ZOOM, animate)
                    everythingNow == null -> return@LaunchedEffect
                    everythingNow.isPoint -> camera.showAt(everythingNow.centre, EVERYONE_MAX_ZOOM, animate)
                    else -> camera.fit(everythingNow, padding, EVERYONE_MAX_ZOOM, animate)
                }
                framed.value = true
            }
        }
        KeepShown(
            shown = shown,
            size = size,
            covered = contentPadding,
            view = {
                val at = camera.position
                MapView(LatLng(at.target.latitude, at.target.longitude), at.zoom.toDouble())
                    .takeIf { framed.value || camera.cameraMoveStartedReason == CameraMoveStartedReason.GESTURE }
            },
            move = { camera.showAt(it.centre, it.zoom, animate = !still) },
        )

        // Once framed or moved by the member: never the map's own first view at 0,0, which is no spot anyone chose.
        if (onCameraMove != null) {
            val latestOnCameraMove by rememberUpdatedState(onCameraMove)
            LaunchedEffect(camera, loaded) {
                if (!loaded) return@LaunchedEffect
                snapshotFlow { camera.position to (framed.value || camera.cameraMoveStartedReason == CameraMoveStartedReason.GESTURE) }
                    .dropWhile { (_, chosen) -> !chosen }
                    .collect { (position, _) ->
                        val centre = LatLng(position.target.latitude, position.target.longitude)
                        latestOnCameraMove(MapCamera(centre, metresPerDp(centre.latitude, position.zoom)))
                    }
            }
        }

        GoogleMap(
            modifier = modifier.onSizeChanged { size = with(density) { DpSize(it.width.toDp(), it.height.toDp()) } },
            cameraPositionState = camera,
            contentPadding = contentPadding,
            uiSettings = uiSettings,
            onMapLoaded = { loaded = true },
            onMapClick = onMapTap?.let { { _ -> it() } },
            onMapLongClick = onLongPress?.let { { at -> it(LatLng(at.latitude, at.longitude)) } },
        ) {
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
 * Whether the camera was moved once already, so later moves ease and its position is one to report; written by
 * the framing effect only.
 */
private class FramedOnce {
    var value by mutableStateOf(false)
}

private fun LatLng.google() = GoogleLatLng(latitude, longitude)

/** How many metres a dp spans at [latitude] and [zoom], on Google's 256 dp world. */
private fun metresPerDp(
    latitude: Double,
    zoom: Float,
): Double = EQUATOR_METRES_PER_DP * cos(Math.toRadians(latitude)) / 2.0.pow(zoom.toDouble())

/** The Earth's circumference over the 256 dp world Google draws at zoom 0. */
private const val EQUATOR_METRES_PER_DP = 40_075_016.686 / 256

private fun MapBounds.google() = LatLngBounds(GoogleLatLng(south, west), GoogleLatLng(north, east))

private const val PATH_OPACITY = 0.85f
private const val RING_FILL_OPACITY = 0.12f
private const val RING_STROKE_OPACITY = 0.5f
private const val PLACE_FILL_OPACITY = 0.14f
private const val PLACE_STROKE_OPACITY = 0.8f
