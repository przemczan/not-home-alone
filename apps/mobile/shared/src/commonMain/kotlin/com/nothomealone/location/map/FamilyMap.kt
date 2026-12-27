package com.nothomealone.location.map

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import com.nothomealone.location.data.PlaceIcon
import org.koin.compose.koinInject

/** A point on the map, in degrees (WGS 84). */
data class LatLng(
    val latitude: Double,
    val longitude: Double,
)

/** Where the family's map comes from (docs/location/maps.md): its own map file, or the hosted map an admin chose. */
enum class MapSource { MapFile, OpenFreeMap, MapTiler, Stadia }

/** The map's style, as `GET /api/v1/location/map` gives it: a URL to load, or the style document itself. */
sealed interface MapStyle {
    data class Url(
        val url: String,
    ) : MapStyle

    /** The style document as JSON text. */
    data class Document(
        val json: String,
    ) : MapStyle
}

/**
 * The family's map as the server describes it, with what the renderer needs to load it from the signed-in
 * server: its [serverOrigin] and the session's [bearerToken], which goes with every request to that origin
 * and never to a hosted provider's (docs/location/decisions/0005).
 */
data class FamilyMapSpec(
    val source: MapSource,
    /** Null while there is no map to draw, such as before the family's map file is made. */
    val style: MapStyle?,
    /** The attribution to show, as HTML with links. */
    val attribution: String,
    /** Whether the admin chose Google Maps for the `play` build's app. */
    val googleMapsInPlayApp: Boolean,
    val serverOrigin: String,
    val bearerToken: String?,
) {
    // Never the session in a log or a crash report.
    override fun toString(): String =
        "FamilyMapSpec(source=$source, style=$style, attribution=$attribution, googleMapsInPlayApp=$googleMapsInPlayApp, " +
            "serverOrigin=$serverOrigin, bearerToken=${bearerToken?.let { "<redacted>" }})"
}

/**
 * A member's position on the map: a dot of their [colour] with their [initials], ringed by its accuracy, and their
 * [name] on a label under it (docs/location/design/redesign.html, "The map"); none for an empty name.
 */
data class MapMarker(
    val id: String,
    val position: LatLng,
    val accuracyMeters: Double,
    val initials: String,
    val colour: Color,
    /** What screen readers say for it: everyone there and where, as "Ola and Jan, School", and what its look says. */
    val label: String,
    val name: String = "",
    /** The member whose card is open. */
    val selected: Boolean = false,
    /** A position too old to trust, drawn faded (design 2, "Last seen"). */
    val stale: Boolean = false,
    /** "Locate now" asks the member's phone: a ring pulses around the dot (design 1.3). */
    val locating: Boolean = false,
    /** The others in the same place, whose faces stand beside this one on the one marker. */
    val others: List<MapFace> = emptyList(),
)

/** One of the people on a shared [MapMarker]. */
data class MapFace(
    val initials: String,
    val colour: Color,
)

/**
 * The member's own dot (location-fixes design 1.5): a dot of [colour] with a white ring and its accuracy ring, no pin
 * and no initials, so it never reads as another member; tapping it is a tap on [id], as on a marker.
 */
data class MapYou(
    val id: String,
    val position: LatLng,
    val accuracyMeters: Double,
    /** Their own colour, or grey while their family doesn't see them. */
    val colour: Color,
    /** What screen readers say for the dot, such as "You, paused". */
    val label: String,
)

/** A member's route for a day of history, oldest point first. */
data class MapPath(
    val points: List<LatLng>,
    val colour: Color,
)

/**
 * One of the family's places on the map: a circle of its radius around its pin, in [colour], with a label of its [icon]
 * and [name] above it (docs/location/design/redesign.html B.4); a place with no name, such as one being placed, has no
 * label.
 */
data class MapPlace(
    val id: String,
    val centre: LatLng,
    val radiusMeters: Double,
    val colour: Color,
    val name: String = "",
    val icon: PlaceIcon = PlaceIcon.Pin,
) {
    /** Where the label stands: the top of the circle, north of the centre by the radius. */
    val labelPosition: LatLng
        get() = LatLng(centre.latitude + radiusMeters / METRES_PER_DEGREE_OF_LATITUDE, centre.longitude)
}

/** A degree of latitude on the ground, near enough everywhere for a label's spot. */
private const val METRES_PER_DEGREE_OF_LATITUDE = 111_320.0

/**
 * Where the camera is now: the spot in the middle of the map's free part, under a pin drawn there, and how many metres a dp spans there, so a circle
 * drawn over the map, such as a new place's around the pin, has the radius it has on the ground.
 */
data class MapCamera(
    val centre: LatLng,
    val metresPerDp: Double,
)

/** What the camera shows: every marker and the path, one point close up, or a place's circle whole. */
sealed interface MapFocus {
    /**
     * What the member asked to see, without where it is now: the camera frames again only when this changes,
     * never as a position moves or a path grows, so their own panning and zooming stay.
     */
    val intent: Any

    /** Every marker and the path, framed again when [key] changes, such as the day a history shows. */
    data class Everything(
        val key: Any? = null,
    ) : MapFocus {
        override val intent: Any get() = this
    }

    /** [position] close up, framed again only when it follows another [key], such as another member. */
    data class On(
        val position: LatLng,
        val key: String,
    ) : MapFocus {
        override val intent: Any get() = Following(key)
    }

    /** The circle of [radiusMeters] around [centre] whole, such as a place's, framed again only when it follows another [key]. */
    data class Area(
        val centre: LatLng,
        val radiusMeters: Double,
        val key: String,
    ) : MapFocus {
        override val intent: Any get() = Following(key)
    }
}

private data class Following(
    val key: String,
)

/** One way of drawing the family's map: MapLibre Compose on every phone, Google Maps in Android's `play` build. */
interface FamilyMapRenderer {
    /** Whether it draws the family's [MapStyle], so has no map without one; Google Maps draws its own. */
    val drawsFromStyle: Boolean get() = true

    /** Forgets the tiles kept on the phone, before a map that failed is tried again. */
    suspend fun clearCache() = Unit

    /**
     * Draws the map with [places] under the [markers] and [you]; [onCameraMove], when given, hears where the camera
     * is once the map shows and again as it moves, and [onLongPress], when given, the spot a long-press on the map
     * itself was at, never one on a marker, as [onMapTap] hears a tap. [contentPadding] is the part of the map covered, such as by a panel:
     * the camera frames what is asked for in the part left, and stays still as the panel changes ([Framing]); the
     * attribution stands above it. [onLoadFailed] hears that the map couldn't load, or shows nothing ([MapLoading]).
     */
    @Composable
    fun Draw(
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
    )
}

/**
 * The renderers the build has: [mapLibre] always, and [googleMaps] only in a `play` build made with a Google
 * Maps API key, as the SDK reads its key only from the manifest (docs/location/maps.md#prototypes-for-the-build).
 */
data class FamilyMapRenderers(
    val mapLibre: FamilyMapRenderer,
    val googleMaps: FamilyMapRenderer? = null,
) {
    /** Google Maps where the admin chose it and the build has it; MapLibre otherwise. */
    fun forSpec(spec: FamilyMapSpec): FamilyMapRenderer = googleMaps?.takeIf { spec.googleMapsInPlayApp } ?: mapLibre

    /**
     * Whether there is a map to show: not while the renderer [spec] takes needs a style it has none of yet, such
     * as before the family's map file is made, which Google Maps never waits for.
     */
    fun hasMap(spec: FamilyMapSpec): Boolean = spec.style != null || !forSpec(spec).drawsFromStyle
}

/**
 * The family's map, drawn by the renderer the build and the admin's choice give (docs/location/maps.md#map-libraries):
 * another renderer, as the admin switches to or from Google Maps, draws its map from scratch. MapLibre draws each
 * style from scratch too, as the admin changes the map's source (location-fixes design 3).
 */
@Composable
fun FamilyMap(
    spec: FamilyMapSpec,
    markers: List<MapMarker>,
    modifier: Modifier = Modifier,
    you: MapYou? = null,
    path: MapPath? = null,
    focus: MapFocus = MapFocus.Everything(),
    onMarkerClick: (markerId: String) -> Unit = {},
    places: List<MapPlace> = emptyList(),
    onCameraMove: ((MapCamera) -> Unit)? = null,
    onLongPress: ((LatLng) -> Unit)? = null,
    onMapTap: (() -> Unit)? = null,
    contentPadding: PaddingValues = PaddingValues(),
    onLoadFailed: () -> Unit = {},
    renderers: FamilyMapRenderers = koinInject(),
) {
    val renderer = renderers.forSpec(spec)
    val direction = LocalLayoutDirection.current
    // As plain values: a renderer hands them to its library, which tells a change by comparing them.
    val covered =
        PaddingValues(
            start = contentPadding.calculateStartPadding(direction),
            top = contentPadding.calculateTopPadding(),
            end = contentPadding.calculateEndPadding(direction),
            bottom = contentPadding.calculateBottomPadding(),
        )
    key(renderer) {
        renderer.Draw(
            spec,
            markers,
            you,
            path,
            focus,
            onMarkerClick,
            places,
            onCameraMove,
            onLongPress,
            onMapTap,
            covered,
            onLoadFailed,
            modifier,
        )
    }
}
