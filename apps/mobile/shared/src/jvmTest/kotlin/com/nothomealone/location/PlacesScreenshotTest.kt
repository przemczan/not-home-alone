package com.nothomealone.location

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.AddressKind
import com.nothomealone.location.data.AddressResult
import com.nothomealone.location.data.AddressSearchSource
import com.nothomealone.location.data.Place
import com.nothomealone.location.data.PlaceIcon
import com.nothomealone.location.data.PlaceName
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.places.AddPlaceUiState
import com.nothomealone.location.places.AddressResults
import com.nothomealone.location.places.ConnectionsTick
import com.nothomealone.location.places.FamilyPlaceResult
import com.nothomealone.location.places.FoundAddress
import com.nothomealone.location.places.PlaceActions
import com.nothomealone.location.places.PlaceAlertsOn
import com.nothomealone.location.places.PlaceContent
import com.nothomealone.location.places.PlaceFormActions
import com.nothomealone.location.places.PlaceFormContent
import com.nothomealone.location.places.PlaceFormUiState
import com.nothomealone.location.places.PlaceFormValues
import com.nothomealone.location.places.PlaceRow
import com.nothomealone.location.places.PlaceUiState
import com.nothomealone.location.places.PlacesActions
import com.nothomealone.location.places.PlacesContent
import com.nothomealone.location.places.PlacesUiState
import com.nothomealone.ui.components.PanelView
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The family's places in the design (docs/mobile-app/design/new-design.html, Location), in light and dark, on a
 * 360 × 780 dp phone, as `screenshots/screens/<name>-<light|dark>.png`: the list with a few places and with many, what
 * finding and adding show over it, one place in its views, and the form with its pin, each in the states it can be in,
 * the map drawn by the plain renderer.
 */
@OptIn(ExperimentalTestApi::class)
class PlacesScreenshotTest {
    /** A scene to record: its [content], captured once [act] did what opens what it shows. */
    private class Scene(
        val fontScale: Float = 1f,
        val act: ComposeUiTest.() -> Unit = {},
        val content: @Composable () -> Unit,
    )

    private fun list(
        uiState: PlacesUiState = placesState(),
        search: AddPlaceUiState = AddPlaceUiState(),
        fontScale: Float = 1f,
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(fontScale, act) {
        PlacesContent(uiState, search, remember { TextFieldState() }, actions = PlacesActions(), timeZone = TimeZone.UTC)
    }

    /** The search open over the list, with the words of [search] typed. */
    private fun adding(
        search: AddPlaceUiState,
        fontScale: Float = 1f,
    ) = list(search = search, fontScale = fontScale) {
        onNode(hasContentDescription("Add a place")).performClick()
        waitForIdle()
        if (search.words.isNotEmpty()) onNode(hasSetTextAction()).performTextInput(search.words)
    }

    private fun place(
        uiState: PlaceUiState = schoolState(),
        view: PanelView = PanelView.Folded,
        renderers: FamilyMapRenderers = plainRenderers,
        fontScale: Float = 1f,
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(fontScale, act) {
        PlaceContent(
            uiState = uiState,
            map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
            canSetUpMap = false,
            renderers = renderers,
            actions = PlaceActions(),
            initialView = view,
        )
    }

    private fun form(
        uiState: PlaceFormUiState,
        name: String,
        picking: Boolean = false,
        renderers: FamilyMapRenderers = plainRenderers,
        fontScale: Float = 1f,
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(fontScale, act) {
        PlaceFormContent(
            uiState = uiState,
            name = remember { TextFieldState(name) },
            map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
            renderers = renderers,
            actions = PlaceFormActions(),
            startsPicking = picking,
        )
    }

    /** 27 places, three with someone there: more than fit, with a long name among them. */
    private val busy: PlacesUiState =
        placesState().let { state ->
            val few = (state.places as LoadState.Content).data
            val here = listOf(listOf(LocationStates.ola, LocationStates.jan), listOf(LocationStates.tomek), LocationStates.family)
            val names = listOf("Football pitch on Polna, behind the swimming pool", "Aquapark", "Library", "Dentist", "Dance class")
            val many =
                List(24) { index ->
                    PlaceRow(
                        place =
                            Place(
                                "p-$index",
                                names.getOrElse(index) { "Shop ${index - 4}" },
                                LatLng(52.2, 21.0),
                                100,
                                "m1",
                                PlaceIcon.Shopping,
                            ),
                        alerts = PlaceAlertsOn(arrive = false, leave = index == 1),
                    )
                }
            state.copy(places = LoadState.Content(few.zip(here) { row, who -> row.copy(hereNow = who) } + many, LocationStates.LOADED_AT))
        }

    private fun found(
        name: String,
        area: String,
        kind: AddressKind,
        metres: Double,
    ) = FoundAddress(AddressResult(name, area, kind, LatLng(52.23, 21.01)), metres)

    private val waysIn =
        AddPlaceUiState(
            yourPosition = checkNotNull(LocationStates.you.latest).position,
            yourPlaceName = PlaceName.Near("Chmielna", "Śródmieście"),
        )

    /** A named place: School, already added with Ola there, then what the map knows. */
    private val schools =
        waysIn.copy(
            words = "school",
            family = listOf(FamilyPlaceResult(LocationStates.school, listOf(LocationStates.ola))),
            results =
                AddressResults.Shown(
                    AddressSearchSource.MapFile,
                    listOf(
                        found("Primary School No. 12", "Śródmieście", AddressKind.School, 600.0),
                        found("Nursery School No. 41", "Mokotów", AddressKind.NurserySchool, 3_300.0),
                    ),
                ),
            source = AddressSearchSource.MapFile,
        )

    private val nothing =
        waysIn.copy(
            words = "Dentysta Kowalska",
            results = AddressResults.Shown(AddressSearchSource.MapTiler, emptyList()),
            source = AddressSearchSource.MapTiler,
        )

    private val newPlace =
        PlaceFormValues("", LocationStates.school.centre, radiusMeters = 150, PlaceIcon.Sport).let {
            PlaceFormUiState(
                start = it.centre,
                centre = it.centre,
                address = "Chmielna 12, Warszawa",
                icon = it.icon,
                original = it,
            )
        }

    private val school =
        LocationStates.school.let {
            PlaceFormUiState(
                editing = true,
                place = LoadState.Content(it, LocationStates.LOADED_AT),
                start = it.centre,
                centre = it.centre,
                icon = it.icon,
                original = PlaceFormValues(it.name, it.centre, it.radiusMeters, it.icon),
            )
        }

    private val ticked = placesState(LocationStates.placesTicked(LocationStates.SCHOOL_ID, LocationStates.HOME_ID))
    private val noneTicked = placesState(LocationStates.placesTicked()).copy(noneTicked = true)
    private val tickingSchool = school.copy(tick = ConnectionsTick(ticked = true, saved = false))

    private val offline = LoadState.Error(IllegalStateException("offline"))

    private val scenes: Map<String, Scene> =
        mapOf(
            "location-places" to list(),
            "location-places-busy" to list(busy),
            "location-places-text-200" to list(busy, fontScale = 2f),
            "location-places-find" to list { onNode(hasSetTextAction()).performTextInput("sch") },
            "location-places-ticked" to list(ticked),
            "location-places-ticked-text-200" to list(ticked, fontScale = 2f),
            "location-places-none-ticked" to list(noneTicked),
            "location-places-choose-for-connections" to
                list(noneTicked) { onNode(hasText("Choose a place for integrations")).performClick() },
            "location-places-empty" to list(placesState(emptyList())),
            "location-places-loading" to list(PlacesUiState(), act = { mainClock.advanceTimeBy(400) }),
            "location-places-error" to list(PlacesUiState(offline)),
            "location-place-search" to adding(waysIn),
            "location-place-search-found" to adding(schools),
            "location-place-search-nothing" to adding(nothing),
            "location-place-search-failed" to adding(waysIn.copy(words = "Chmielna 12", results = AddressResults.Failed)),
            "location-place" to place(),
            "location-place-open" to place(view = PanelView.Open),
            "location-place-text-200" to place(fontScale = 2f),
            "location-place-ticked" to
                place(schoolState(place = LocationStates.school.copy(connectionsMayKnow = true)), view = PanelView.Open),
            "location-place-open-text-200" to place(view = PanelView.Open, fontScale = 2f),
            "location-place-options" to place { onNode(hasContentDescription("More options")).performClick() },
            "location-place-delete" to place(schoolState(askingToDelete = true)),
            "location-place-map-failed" to place(renderers = failingRenderers),
            "location-place-gone" to place(PlaceUiState(place = LoadState.Content(null, LocationStates.LOADED_AT))),
            "location-place-pin" to form(newPlace, name = "", picking = true),
            "location-place-new" to form(newPlace, name = "Orlik on Polna"),
            "location-place-edit" to form(school.copy(radiusMeters = 200), name = "School"),
            "location-place-edit-text-200" to form(school, name = "School", fontScale = 2f),
            "location-place-edit-ticked" to form(tickingSchool, name = "School"),
            "location-place-edit-ticked-text-200" to form(tickingSchool, name = "School", fontScale = 2f),
            "location-place-edit-map-failed" to form(school, name = "School", renderers = failingRenderers),
            "location-place-edit-discard" to
                form(school, name = "Ola's school") { onNode(hasContentDescription("Close")).performClick() },
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { LocationHost(mode) { WithFontScale(scene.fontScale) { scene.content() } } }
                        waitForIdle()
                        scene.act(this)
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
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
