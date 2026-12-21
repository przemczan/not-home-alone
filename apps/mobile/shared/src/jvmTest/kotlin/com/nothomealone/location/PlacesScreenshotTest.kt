package com.nothomealone.location

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.AddressKind
import com.nothomealone.location.data.AddressResult
import com.nothomealone.location.data.AddressSearchSource
import com.nothomealone.location.data.PlaceIcon
import com.nothomealone.location.data.PlaceName
import com.nothomealone.location.map.FamilyMap
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.map.MapPlace
import com.nothomealone.location.places.AddPlaceActions
import com.nothomealone.location.places.AddPlaceContent
import com.nothomealone.location.places.AddPlaceUiState
import com.nothomealone.location.places.AddressResults
import com.nothomealone.location.places.FamilyPlaceResult
import com.nothomealone.location.places.FoundAddress
import com.nothomealone.location.places.FoundAt
import com.nothomealone.location.places.LocationPlacesActions
import com.nothomealone.location.places.PlaceActions
import com.nothomealone.location.places.PlaceCardContent
import com.nothomealone.location.places.PlaceFormActions
import com.nothomealone.location.places.PlaceFormContent
import com.nothomealone.location.places.PlaceFormUiState
import com.nothomealone.location.places.PlaceUiState
import com.nothomealone.location.places.PlacesSheetListContent
import com.nothomealone.location.places.matchedRanges
import com.nothomealone.ui.components.BottomSheetSurface
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The family's places (docs/location/design/redesign.html B.4 to B.6): the places in the map's sheet, a place's card and a
 * just-added one's, "Add a place" as it opens, while typing an address, with a named place, with nothing found and with the search failed, and the
 * new place's pin, name, icon and radius, and editing one; with no places yet, and a place's delete confirm. In light
 * and dark, on a 360 × 780 dp phone, as `screenshots/screens/<design number>-<name>-<light|dark>.png`, the map drawn by
 * the plain renderer.
 */
@OptIn(ExperimentalTestApi::class)
class PlacesScreenshotTest {
    /** [content] in the map's sheet, [height] tall, over the map with the family's places on it, as B.4 frames it. */
    private fun inSheet(
        height: Dp,
        content: @Composable () -> Unit,
    ): @Composable () -> Unit =
        {
            Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.muted)) {
                FamilyMap(
                    spec = LocationStates.readyMap,
                    markers = emptyList(),
                    places =
                        LocationStates.places.map {
                            MapPlace(
                                it.id,
                                it.centre,
                                it.radiusMeters.toDouble(),
                                NhaTheme.colors.info,
                                it.name,
                                it.icon,
                            )
                        },
                    renderers = plainRenderers,
                    modifier = Modifier.fillMaxSize(),
                )
                BottomSheetSurface(
                    title = null,
                    onClose = null,
                    fullHeight = true,
                    scrollContent = false,
                    modifier = Modifier.align(Alignment.BottomCenter).height(height),
                ) { content() }
            }
        }

    private fun card(uiState: PlaceUiState): @Composable () -> Unit = inSheet(CARD_HEIGHT) { PlaceCardContent(uiState, PlaceActions()) }

    private fun search(
        uiState: AddPlaceUiState,
        words: String = uiState.words,
    ): @Composable () -> Unit = { AddPlaceContent(uiState, remember { TextFieldState(words) }, AddPlaceActions(), focusOnOpen = false) }

    private fun found(
        name: String,
        words: String,
        area: String,
        kind: AddressKind,
        metres: Double,
    ) = FoundAddress(AddressResult(name, area, kind, LatLng(52.23, 21.01)), metres, matchedRanges(name, words))

    /** B.5 typing an address: the house numbers nearest first, then the street. The pinned Geist lacks "ł", so another street. */
    private val typing =
        AddPlaceUiState(
            words = "Chmielna 12",
            results =
                AddressResults.Shown(
                    AddressSearchSource.MapFile,
                    listOf(
                        found("Chmielna 12", "Chmielna 12", "Śródmieście, Warszawa", AddressKind.Address, 1_150.0),
                        found("Chmielna 12A", "Chmielna 12", "Śródmieście, Warszawa", AddressKind.Address, 1_260.0),
                        found("Chmielna 120", "Chmielna 12", "Wola, Warszawa", AddressKind.Address, 4_600.0),
                        found("Chmielna", "Chmielna 12", "Śródmieście", AddressKind.Street, 1_100.0),
                    ),
                ),
            source = AddressSearchSource.MapFile,
        )

    /** B.5 with a named place: School, already added with Ola there, then the schools on the map. */
    private val named =
        AddPlaceUiState(
            words = "school",
            family = listOf(FamilyPlaceResult(LocationStates.school, listOf(LocationStates.ola), listOf(0..5))),
            results =
                AddressResults.Shown(
                    AddressSearchSource.MapFile,
                    listOf(
                        found("Primary School No. 12", "school", "Śródmieście", AddressKind.School, 600.0),
                        found("Batory High School", "school", "Śródmieście", AddressKind.School, 1_400.0),
                        found("Music School No. 4", "school", "Mokotów", AddressKind.School, 2_900.0),
                        found("Nursery School No. 41", "school", "Mokotów", AddressKind.NurserySchool, 3_300.0),
                    ),
                ),
            source = AddressSearchSource.MapFile,
        )

    /** B.6: Grandma's at an address found, the family home's icon picked. */
    private fun newPlace(name: String): @Composable () -> Unit =
        {
            PlaceFormContent(
                uiState =
                    PlaceFormUiState(
                        start = LocationStates.school.centre,
                        centre = LocationStates.school.centre,
                        address = FoundAt("Chmielna 12", "Śródmieście, Warszawa", AddressKind.Address),
                        icon = PlaceIcon.FamilyHome,
                    ),
                name = remember { TextFieldState(name) },
                map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                renderers = plainRenderers,
                actions = PlaceFormActions(),
            )
        }

    private val editSchool: @Composable () -> Unit = {
        PlaceFormContent(
            uiState =
                PlaceFormUiState(
                    editing = true,
                    place = LoadState.Content(LocationStates.school, LocationStates.LOADED_AT),
                    start = LocationStates.school.centre,
                    centre = LocationStates.school.centre,
                    icon = PlaceIcon.School,
                    radiusMeters = 300,
                ),
            name = remember { TextFieldState("School") },
            map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
            renderers = plainRenderers,
            actions = PlaceFormActions(),
        )
    }

    /** School just added: nothing on yet, nobody there. */
    private val justAdded =
        schoolState().let { state ->
            state.copy(
                place = (state.place as LoadState.Content).let { LoadState.Content(it.data!!.copy(hereNow = emptyList()), it.loadedAt) },
                alerts =
                    (state.alerts as LoadState.Content).let { loaded ->
                        LoadState.Content(loaded.data.map { it.copy(onArrive = false, onLeave = false) }, loaded.loadedAt)
                    },
            )
        }

    private val yourPosition = checkNotNull(LocationStates.you.latest).position

    private val scenes: Map<String, @Composable () -> Unit> =
        mapOf(
            "B.4-location-places-sheet" to inSheet(LIST_HEIGHT) { PlacesSheetListContent(placesState(), LocationPlacesActions()) },
            "B.4-location-place-card" to card(schoolState()),
            "B.4-location-place-gone" to card(PlaceUiState(place = LoadState.Content(null, LocationStates.LOADED_AT))),
            "B.6-location-place-added" to card(justAdded),
            "B.5-location-add-place" to
                search(
                    AddPlaceUiState(
                        yourPosition = yourPosition,
                        yourPlaceName = PlaceName.Near("Chmielna", "Śródmieście"),
                    ),
                ),
            "B.5-location-add-place-typing" to search(typing),
            "B.5-location-add-place-named" to search(named),
            "B.5-location-add-place-nothing" to
                search(
                    AddPlaceUiState(
                        words = "Dentysta Kowalska",
                        results = AddressResults.Shown(AddressSearchSource.MapFile, emptyList()),
                        source = AddressSearchSource.MapFile,
                    ),
                ),
            "B.5-location-add-place-failed" to
                search(
                    AddPlaceUiState(
                        words = "Chmielna 12",
                        yourPosition = yourPosition,
                        yourPlaceName = PlaceName.Near("Chmielna", "Śródmieście"),
                        results = AddressResults.Failed,
                        source = AddressSearchSource.MapTiler,
                    ),
                ),
            "B.6-location-new-place" to newPlace("Grandma's"),
            "B.6-location-edit-place" to editSchool,
            "B.4-location-places-empty" to
                inSheet(LIST_HEIGHT) { PlacesSheetListContent(placesState(emptyList()), LocationPlacesActions()) },
            "B.4-location-delete-place" to card(schoolState(askingToDelete = true)),
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        val systemTimeZone = java.util.TimeZone.getDefault()
        java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("UTC"))
        try {
            scenes.forEach { (key, scene) ->
                listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                    val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                    try {
                        runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                            setContent { LocationHost(mode) { scene() } }
                            waitForIdle()
                            onAllNodes(isRoot()).onLast().captureRoboImage(path)
                        }
                    } catch (error: AssertionError) {
                        failures += "$path: ${error.message}"
                    } catch (error: Exception) {
                        fail("$path couldn't be rendered", error)
                    }
                }
            }
        } finally {
            java.util.TimeZone.setDefault(systemTimeZone)
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
        val LIST_HEIGHT = 330.dp
        val CARD_HEIGHT = 468.dp
    }
}
