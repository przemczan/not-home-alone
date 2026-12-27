package com.nothomealone.location.map

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.DpRect
import androidx.compose.ui.unit.LayoutDirection
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.minimumTouchTarget
import com.nothomealone.ui.theme.tappable
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.dropWhile
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonArray
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import org.maplibre.compose.camera.CameraFit
import org.maplibre.compose.camera.CameraMoveReason
import org.maplibre.compose.camera.CameraUpdate
import org.maplibre.compose.expressions.dsl.asNumber
import org.maplibre.compose.expressions.dsl.const
import org.maplibre.compose.expressions.dsl.convertToColor
import org.maplibre.compose.expressions.dsl.dp
import org.maplibre.compose.expressions.dsl.exponential
import org.maplibre.compose.expressions.dsl.feature
import org.maplibre.compose.expressions.dsl.interpolate
import org.maplibre.compose.expressions.dsl.times
import org.maplibre.compose.expressions.dsl.zoom
import org.maplibre.compose.expressions.value.LineCap
import org.maplibre.compose.expressions.value.LineJoin
import org.maplibre.compose.interaction.ClickResult
import org.maplibre.compose.interaction.MapInteractions
import org.maplibre.compose.layers.CircleLayer
import org.maplibre.compose.layers.LineLayer
import org.maplibre.compose.logging.MapLogSource
import org.maplibre.compose.logging.MapLogger
import org.maplibre.compose.logging.MapLogging
import org.maplibre.compose.map.MapEvent
import org.maplibre.compose.map.MapRuntime
import org.maplibre.compose.map.MapState
import org.maplibre.compose.map.MaplibreMap
import org.maplibre.compose.map.StyleLoadState
import org.maplibre.compose.map.createMapRuntime
import org.maplibre.compose.map.rememberMapState
import org.maplibre.compose.offline.OfflineStorageState
import org.maplibre.compose.offline.offlineStorage
import org.maplibre.compose.overlay.AttributionLinks
import org.maplibre.compose.resource.MapRequestInterceptor
import org.maplibre.compose.sources.GeoJsonData
import org.maplibre.compose.sources.rememberGeoJsonSource
import org.maplibre.compose.style.BaseStyle
import org.maplibre.compose.util.DelicateMaplibreComposeApi
import org.maplibre.compose.util.DpPadding
import org.maplibre.spatialk.geojson.BoundingBox
import org.maplibre.spatialk.geojson.Position
import kotlin.concurrent.atomics.AtomicReference
import kotlin.concurrent.atomics.ExperimentalAtomicApi
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds

/**
 * The family's map drawn with MapLibre Compose, on Android in both builds and on the iPhone
 * (docs/location/maps.md#map-libraries): the places' circles, the accuracy rings and a day's path as layers of the map,
 * the places' labels, the member's own dot and the markers as Compose drawn over their spots, and the app's own
 * attribution at the lower left, above the content padding, in place of MapLibre's. North stays up, as on the web: no
 * rotating or tilting by accident. It draws only a spec with a style, as `FamilyMapArea` shows why there is no map until
 * there is one, and tells when the newest style failed to load or draws nothing ([MapLoading]).
 */
@OptIn(ExperimentalAtomicApi::class)
object MapLibreFamilyMap :
    FamilyMapRenderer,
    SignOutCleaner {
    /** The server and session the last map drew with, which the request interceptor reads from network threads. */
    private val session = AtomicReference(MapSession(serverOrigin = "", bearerToken = null))

    /**
     * One runtime for the app's life, as MapLibre's default is, so the map's cache is shared and nothing is
     * closed under a map. Its interceptor is fixed when it is made, so it reads the session as it is now.
     */
    private val runtime: MapRuntime by lazy {
        countFailedTiles()
        createMapRuntime {
            requestInterceptor =
                MapRequestInterceptor(headers = { request ->
                    val current = session.load()
                    mapRequestHeaders(request.url, current.serverOrigin, current.bearerToken)
                })
        }
    }

    /** How many tiles failed since the app started, whichever map they were for. */
    private val failedTiles = MutableStateFlow(0)

    /**
     * MapLibre Compose has no event for a tile that failed: the engine only logs it. The log is the whole process's, and
     * still goes where it went.
     */
    @OptIn(DelicateMaplibreComposeApi::class)
    private fun countFailedTiles() {
        MapLogging.logger =
            MapLogger { record ->
                MapLogging.platformLogger.log(record)
                if (record.source == MapLogSource.NativeEngine && record.message.startsWith(TILE_FAILED)) failedTiles.update { it + 1 }
            }
    }

    /** The source of the last map drawn: leaving the family's map file clears its tiles ([forgetMapFileLeft]). */
    private val lastSource = AtomicReference<MapSource?>(null)

    /** The session ends with sign-out, so a map still loading sends it no more. */
    override suspend fun clear() {
        session.store(MapSession(serverOrigin = "", bearerToken = null))
    }

    /** Best effort, and never for long: the map is tried again whether or not its tiles went. */
    override suspend fun clearCache() {
        withTimeoutOrNull(CLEAR_LIMIT) { clearTiles() }
    }

    private val northUp =
        MapInteractions(MapInteractions.Standard) {
            camera {
                rotate { enabled = false }
                pitch { enabled = false }
            }
        }

    /** North up, with a tap on the map telling [onMapTap] and a long-press [onLongPress] where, never those on a marker drawn over it. */
    @Composable
    private fun rememberInteractions(
        onLongPress: ((LatLng) -> Unit)?,
        onMapTap: (() -> Unit)?,
    ): MapInteractions {
        val latestOnLongPress by rememberUpdatedState(onLongPress)
        val latestOnMapTap by rememberUpdatedState(onMapTap)
        return remember {
            MapInteractions(northUp) {
                callbacks {
                    click {
                        onEvent {
                            val tapped = latestOnMapTap ?: return@onEvent ClickResult.Pass
                            tapped()
                            ClickResult.Consume
                        }
                    }
                    longClick {
                        onEvent { event ->
                            val pressed = latestOnLongPress ?: return@onEvent ClickResult.Pass
                            // No spot while the map has none to give, such as before its style loads.
                            val at = event.position ?: return@onEvent ClickResult.Pass
                            pressed(LatLng(at.latitude, at.longitude))
                            ClickResult.Consume
                        }
                    }
                }
            }
        }
    }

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
        // Never without one: FamilyMapRenderers.hasMap.
        val style = spec.style ?: return
        // Set while composing, before the map is shown and asks for its style, so the first request goes
        // signed in; setting the same value again on recomposition changes nothing.
        session.store(MapSession(spec.serverOrigin, spec.bearerToken))
        // The newest style that loaded or failed. A newer one loads under it, so the screen never flashes empty, and
        // takes its place once it loaded; one that fails takes it too, so the old map never stands in for it (design 3).
        var settled by remember { mutableStateOf(style) }
        val scope = rememberCoroutineScope()
        val drawn = if (settled == style) listOf(style) else listOf(style, settled)
        Box(modifier = modifier) {
            drawn.forEach { shown ->
                // Each style has a map of its own, drawn from scratch: a new style never draws over the old one.
                key(shown) {
                    val newest = shown == style
                    StyledMap(
                        spec = spec,
                        style = shown,
                        markers = markers,
                        you = you,
                        path = path,
                        focus = focus,
                        onMarkerClick = onMarkerClick,
                        places = places,
                        onCameraMove = onCameraMove?.takeIf { newest },
                        onLongPress = onLongPress?.takeIf { newest },
                        onMapTap = onMapTap?.takeIf { newest },
                        contentPadding = contentPadding,
                        onSettled = { failed ->
                            if (newest) {
                                settled = shown
                                if (failed) onLoadFailed() else scope.launch { forgetMapFileLeft(spec.source) }
                            }
                        },
                        modifier = Modifier.matchParentSize(),
                    )
                }
            }
        }
    }

    /** The map of one [style], which tells [onSettled] once the style loaded, and whenever the map failed. */
    @Composable
    private fun StyledMap(
        spec: FamilyMapSpec,
        style: MapStyle,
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
        onSettled: (failed: Boolean) -> Unit,
        modifier: Modifier,
    ) {
        val baseStyle =
            when (style) {
                is MapStyle.Url -> BaseStyle.Uri(style.url)
                is MapStyle.Document -> BaseStyle.Json(style.json)
            }
        val rings = remember(markers, you) { accuracyRings(markers, you).toString() }
        val circles = remember(places) { placeCircles(places).toString() }
        val mapState =
            rememberMapState(runtime = runtime, baseStyle = baseStyle) {
                CircleLayer(
                    id = OWN_LAYERS + "places",
                    source = rememberGeoJsonSource(GeoJsonData.JsonString(circles)),
                    radius = groundRadius(),
                    color = feature["colour"].convertToColor(),
                    opacity = const(PLACE_FILL_OPACITY),
                    strokeColor = feature["colour"].convertToColor(),
                    strokeWidth = const(NhaSpacing.space0Point5),
                    strokeOpacity = const(PLACE_STROKE_OPACITY),
                )
                if (path != null && path.points.size > 1) {
                    val route = remember(path) { lineOf(path.points).toString() }
                    LineLayer(
                        id = OWN_LAYERS + "path",
                        source = rememberGeoJsonSource(GeoJsonData.JsonString(route)),
                        color = const(path.colour),
                        opacity = const(PATH_OPACITY),
                        width = const(NhaSpacing.space1),
                        cap = const(LineCap.Round),
                        join = const(LineJoin.Round),
                    )
                }
                CircleLayer(
                    id = OWN_LAYERS + "accuracy",
                    source = rememberGeoJsonSource(GeoJsonData.JsonString(rings)),
                    radius = groundRadius(),
                    color = feature["colour"].convertToColor(),
                    opacity = const(RING_FILL_OPACITY),
                    strokeColor = feature["colour"].convertToColor(),
                    strokeWidth = const(NhaSpacing.spacePx),
                    strokeOpacity = const(RING_STROKE_OPACITY),
                )
            }
        val latestOnSettled by rememberUpdatedState(onSettled)
        LaunchedEffect(mapState) {
            snapshotFlow { mapState.style.loadState }.first { it is StyleLoadState.Ready }
            latestOnSettled(false)
        }
        WatchForFailure(mapState, onFailed = { latestOnSettled(true) })
        val framing = remember(mapState) { Framing() }
        FrameCamera(mapState, framing, focus, everythingShown(markers, path), contentPadding)
        if (onCameraMove != null) ReportCamera(mapState, framing, contentPadding, onCameraMove)
        MaplibreMap(
            modifier = modifier,
            state = mapState,
            // Without viewportInsets for what is covered: MapLibre moves the map with them, as the panel changes.
            interactions = rememberInteractions(onLongPress, onMapTap),
            overlay = {
                // Each named place's label stands on the top of its circle, under the markers.
                places.filter { it.name.isNotEmpty() }.forEach { place ->
                    key(place.id) {
                        MapPlaceLabel(
                            place = place,
                            modifier =
                                Modifier
                                    .placedAt(Position(place.labelPosition.longitude, place.labelPosition.latitude), Alignment.BottomCenter)
                                    .padding(bottom = NhaSpacing.space1),
                        )
                    }
                }
                if (you != null) {
                    Box(
                        modifier =
                            Modifier
                                .placedAt(Position(you.position.longitude, you.position.latitude))
                                .minimumTouchTarget()
                                .tappable { onMarkerClick(you.id) },
                        contentAlignment = Alignment.Center,
                    ) {
                        MapYouDot(you)
                    }
                }
                // The member whose card is open is drawn last, over the others.
                markers.sortedBy { it.selected }.forEach { marker ->
                    key(marker.id) {
                        Box(
                            modifier =
                                Modifier
                                    .placedAt(Position(marker.position.longitude, marker.position.latitude))
                                    .minimumTouchTarget()
                                    .tappable { onMarkerClick(marker.id) },
                            contentAlignment = Alignment.Center,
                        ) {
                            MapMarkerPin(marker)
                        }
                    }
                }
                // "© OpenStreetMap" at the lower left of every map, its info button opening the provider's credits, each
                // linking to its page (docs/location/maps.md#attribution).
                MapAttribution(
                    attribution = spec.attribution,
                    modifier = Modifier.align(Alignment.BottomStart).padding(contentPadding),
                ) {
                    AttributionLinks(attributions = listOf(spec.attribution))
                }
            },
        )
    }

    /**
     * Clears the tiles MapLibre keeps once the map moved from the family's map file to another source (design 3), so
     * the old area never shows again, offline either. Best effort: a cache that couldn't be cleared is tried again
     * with the next map drawn.
     */
    private suspend fun forgetMapFileLeft(source: MapSource) {
        if (lastSource.load() == MapSource.MapFile && source != MapSource.MapFile) {
            if (!clearTiles()) return
        }
        lastSource.store(source)
    }

    /** Clears the tiles MapLibre keeps on the phone; false when it couldn't. */
    private suspend fun clearTiles(): Boolean {
        val storage = runtime.offlineStorage
        return try {
            if (storage.state.first { it !is OfflineStorageState.Loading } !is OfflineStorageState.Ready) return false
            storage.clearAmbientCache()
            true
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Tells [onFailed] when the map can't be shown: its style failed, or isn't there in time, also once the engine gave
     * its surface up; or its tiles failed or never came, with none drawn ([MapLoading]). Only while the app is on the
     * screen, as MapLibre draws nothing behind it.
     */
    @OptIn(FlowPreview::class)
    @Composable
    private fun WatchForFailure(
        mapState: MapState,
        onFailed: () -> Unit,
    ) {
        val lifecycle = LocalLifecycleOwner.current.lifecycle
        val latestOnFailed by rememberUpdatedState(onFailed)
        LaunchedEffect(mapState, lifecycle) {
            val loading = MapLoading()
            val failedBefore = failedTiles.value
            lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
                launch {
                    snapshotFlow { mapState.style.loadState }.first { it is StyleLoadState.Failed }
                    latestOnFailed()
                }
                launch {
                    failedTiles.first { it > failedBefore }
                    loading.onTileFailed()
                }
                launch {
                    mapState.events
                        .filter { it == MapEvent.Idle && !loading.drawn }
                        // The engine logs on a thread of its own, so a tile that failed may be told after the idle it led to.
                        .debounce(LOG_LAG)
                        .collect { if (loading.failedAtIdle(mapState.showsTiles())) latestOnFailed() }
                }
                launch {
                    snapshotFlow { mapState.style.loadState == StyleLoadState.Ready }.collectLatest { ready ->
                        delay(MAP_LOAD_LIMIT)
                        if (!ready || loading.failedAtTimeLimit(mapState.showsTiles())) latestOnFailed()
                    }
                }
            }
        }
    }

    /** Whether anything of the style's own tiles is drawn, the family's places, rings and path aside. */
    private suspend fun MapState.showsTiles(): Boolean {
        val size = viewport?.size ?: return false
        val tileLayers =
            style.layers
                .map { it.id }
                .filterNot { it.startsWith(OWN_LAYERS) }
                .toSet()
        return try {
            queryRenderedFeatures(DpRect(DpOffset.Zero, size), tileLayers).isNotEmpty()
        } catch (left: CancellationException) {
            // The map lost its surface meanwhile, which MapLibre ends as a cancellation of the query alone.
            currentCoroutineContext().ensureActive()
            false
        }
    }

    /**
     * Moves the camera to what [focus] shows, in the part of the map [covered] leaves: once there is something to show,
     * and again only when its [intent][MapFocus.intent] changes ([Framing]). The first move jumps; later ones ease, unless
     * the phone asks for reduced motion.
     */
    @Composable
    private fun FrameCamera(
        mapState: MapState,
        framing: Framing,
        focus: MapFocus,
        everything: MapBounds?,
        covered: PaddingValues,
    ) {
        val still by rememberUpdatedState(NhaTheme.reducedMotion)
        val latestFocus by rememberUpdatedState(focus)
        val latestEverything by rememberUpdatedState(everything)
        val latestCovered by rememberUpdatedState(covered)
        val nothingToShow = focus is MapFocus.Everything && everything == null
        LaunchedEffect(mapState, focus.intent, nothingToShow) {
            val intent = latestFocus.intent
            if (nothingToShow || !framing.isDue(intent)) return@LaunchedEffect
            while (true) {
                try {
                    // By then the screen is laid out, so what is covered is known.
                    mapState.awaitViewport()
                    val again = framing.framed
                    val coveredNow = if (again) onceStill { latestCovered } else latestCovered
                    // Asked for once, also when a hand on the map or a marker that vanishes cuts the move short.
                    if (again) framing.show(intent)
                    mapState.frame(latestFocus, latestEverything, coveredNow.toDpPadding(), animate = again && !still)
                    framing.show(intent)
                    return@LaunchedEffect
                } catch (moved: CancellationException) {
                    // The map moved to another surface or engine mid-move, which MapLibre ends as a cancellation of
                    // the move alone: while this effect still runs and nothing was framed yet, frame again, or the
                    // camera stays at 0,0. A later move cut short stays so, as the member may have panned.
                    ensureActive()
                    if (framing.framed) throw moved
                    delay(REFRAME_DELAY_MS)
                }
            }
        }
    }

    /**
     * Tells [onCameraMove] the spot in the middle of the part [covered] leaves, as it is now, on each move and as the
     * covered part changes, once the camera was framed or the member moved it: never the map's own first view at 0,0,
     * which is no spot anyone chose. The camera's own centre is in the middle of what was free when it was framed.
     */
    @Composable
    private fun ReportCamera(
        mapState: MapState,
        framing: Framing,
        covered: PaddingValues,
        onCameraMove: (MapCamera) -> Unit,
    ) {
        val latest by rememberUpdatedState(onCameraMove)
        val latestCovered by rememberUpdatedState(covered)
        LaunchedEffect(mapState) {
            snapshotFlow {
                val chosen = framing.framed || mapState.cameraMoveReason == CameraMoveReason.Gesture
                Triple(mapState.cameraPosition, latestCovered, chosen)
            }.dropWhile { (_, _, chosen) -> !chosen }
                .collect { (position, covered, _) ->
                    val spot =
                        LatLng(position.center.latitude, position.center.longitude)
                            .movedOnScreen(freeMiddle(covered) - freeMiddle(position.padding.toPaddingValues()), worldWidth(position.zoom))
                    latest(MapCamera(spot, metresPerDp(spot.latitude, position.zoom)))
                }
        }
    }

    /** Moves the camera to what [focus] shows, in the part [covered] leaves. */
    private suspend fun MapState.frame(
        focus: MapFocus,
        everything: MapBounds?,
        covered: DpPadding,
        animate: Boolean,
    ) {
        when {
            focus is MapFocus.On -> showAt(focus.position, FOCUS_ZOOM, covered, animate)
            focus is MapFocus.Area -> fit(focus.bounds(), covered, animate, AREA_PADDING, FOCUS_ZOOM)
            everything == null -> Unit
            everything.isPoint -> showAt(everything.centre, EVERYONE_MAX_ZOOM, covered, animate)
            else -> fit(everything, covered, animate, EVERYONE_PADDING, EVERYONE_MAX_ZOOM)
        }
    }

    /** Moves the camera with [position] in the middle of what [covered] leaves; the camera keeps that padding until it moves again. */
    private suspend fun MapState.showAt(
        position: LatLng,
        zoom: Double,
        covered: DpPadding,
        animate: Boolean,
    ) {
        val center = Position(position.longitude, position.latitude)
        if (animate) {
            animateCamera(CameraUpdate(center = center, zoom = zoom, padding = covered))
        } else {
            setCameraPosition(cameraPosition.copy(center = center, zoom = zoom, padding = covered))
        }
    }

    private suspend fun MapState.fit(
        bounds: MapBounds,
        covered: DpPadding,
        animate: Boolean,
        room: Dp,
        maxZoom: Double,
    ) {
        val box = BoundingBox(west = bounds.west, south = bounds.south, east = bounds.east, north = bounds.north)
        val padding = DpPadding(room, room, room, room)
        val fitted =
            try {
                cameraForBounds(box, CameraFit(cameraPadding = covered, fitPadding = padding))
            } catch (error: IllegalStateException) {
                // The engine can't frame these bounds, such as with no room left for them: their middle shows instead, as a
                // map never framed is at 0,0. A cancellation is one too.
                if (error is CancellationException) throw error
                showAt(bounds.centre, maxZoom, covered, animate)
                return
            }
        // Never closer than [maxZoom]: a few members close together are shown as one would be, not from a metre away.
        showAt(
            LatLng(fitted.center.latitude, fitted.center.longitude),
            min(fitted.zoom, maxZoom),
            covered,
            animate,
        )
    }
}

/** The server a map loads from and the session that goes with each request to it, never to another origin. */
private data class MapSession(
    val serverOrigin: String,
    val bearerToken: String?,
)

private fun PaddingValues.toDpPadding() =
    DpPadding(
        left = calculateLeftPadding(LayoutDirection.Ltr),
        top = calculateTopPadding(),
        right = calculateRightPadding(LayoutDirection.Ltr),
        bottom = calculateBottomPadding(),
    )

private fun DpPadding.toPaddingValues() = PaddingValues.Absolute(left = left, top = top, right = right, bottom = bottom)

/** A circle's radius in dp from its `radius0`, its radius at zoom 0: the same on the ground, twice the size at each zoom. */
private fun groundRadius() =
    interpolate(
        exponential(2f),
        zoom(),
        0 to feature["radius0"].asNumber().dp,
        MAX_ZOOM to (feature["radius0"].asNumber() * const(MAX_ZOOM_SCALE)).dp,
    )

/**
 * Each marker's accuracy ring and the member's own, its radius at zoom 0 in dp, which the layer doubles per zoom, and its
 * colour.
 */
private fun accuracyRings(
    markers: List<MapMarker>,
    you: MapYou?,
): JsonObject =
    featureCollection(
        markers.map { circleFeature(it.position, it.accuracyMeters, it.colour) } +
            listOfNotNull(you?.let { circleFeature(it.position, it.accuracyMeters, it.colour) }),
    )

/** Each place's circle, as the accuracy rings are drawn. */
private fun placeCircles(places: List<MapPlace>): JsonObject =
    featureCollection(places.map { circleFeature(it.centre, it.radiusMeters, it.colour) })

private fun circleFeature(
    centre: LatLng,
    radiusMeters: Double,
    colour: Color,
): JsonObject =
    buildJsonObject {
        put("type", "Feature")
        putJsonObject("geometry") {
            put("type", "Point")
            putJsonArray("coordinates") {
                add(centre.longitude)
                add(centre.latitude)
            }
        }
        putJsonObject("properties") {
            put("radius0", radiusMeters / metresPerDp(centre.latitude, zoom = 0.0))
            put("colour", cssColour(colour))
        }
    }

/** How wide the world is at [zoom], in dp. */
private fun worldWidth(zoom: Double): Double = WORLD_WIDTH * 2.0.pow(zoom)

/** How many metres a dp spans at [latitude] and [zoom], on MapLibre's 512 dp world. */
private fun metresPerDp(
    latitude: Double,
    zoom: Double,
): Double = EQUATOR_METRES * cos(latitude * PI / 180) / worldWidth(zoom)

/** A day's path as one line, oldest point first. */
private fun lineOf(points: List<LatLng>): JsonObject =
    featureCollection(
        listOf(
            buildJsonObject {
                put("type", "Feature")
                putJsonObject("geometry") {
                    put("type", "LineString")
                    putJsonArray("coordinates") {
                        points.forEach { point ->
                            addJsonArray {
                                add(point.longitude)
                                add(point.latitude)
                            }
                        }
                    }
                }
                putJsonObject("properties") {}
            },
        ),
    )

private fun featureCollection(features: List<JsonObject>): JsonObject =
    buildJsonObject {
        put("type", "FeatureCollection")
        put("features", buildJsonArray { features.forEach(::add) })
    }

/** A colour as the style's expressions read it, opaque: the layers set their own opacity. */
private fun cssColour(colour: Color): String =
    "rgb(${(colour.red * 255).roundToInt()}, ${(colour.green * 255).roundToInt()}, ${(colour.blue * 255).roundToInt()})"

/** The Earth's circumference, and how wide MapLibre draws it at zoom 0, in dp. */
private const val EQUATOR_METRES = 40_075_016.686
private const val WORLD_WIDTH = 512

/** How MapLibre Native's log line of a tile that failed starts. */
private const val TILE_FAILED = "Failed to load tile "

/** How this map's own layers, over the style's, are named. */
private const val OWN_LAYERS = "nha-"

private val LOG_LAG = 500.milliseconds
private val CLEAR_LIMIT = 5.seconds

/** The deepest zoom the ring's radius is interpolated to, and its scale there. */
private const val MAX_ZOOM = 24
private const val MAX_ZOOM_SCALE = 16_777_216f

/** A breath before framing again on a map that just moved, so a map moving on and on never spins. */
private const val REFRAME_DELAY_MS = 100L

private const val PATH_OPACITY = 0.85f
private const val RING_FILL_OPACITY = 0.12f
private const val RING_STROKE_OPACITY = 0.5f
private const val PLACE_FILL_OPACITY = 0.14f
private const val PLACE_STROKE_OPACITY = 0.8f
