package com.nothomealone.location

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.places.AddPlaceActions
import com.nothomealone.location.places.AddPlaceUiState
import com.nothomealone.location.places.AddressResults
import com.nothomealone.location.places.PlaceActions
import com.nothomealone.location.places.PlaceContent
import com.nothomealone.location.places.PlaceDetails
import com.nothomealone.location.places.PlaceFormActions
import com.nothomealone.location.places.PlaceFormContent
import com.nothomealone.location.places.PlaceFormUiState
import com.nothomealone.location.places.PlaceFormValues
import com.nothomealone.location.places.PlaceUiState
import com.nothomealone.location.places.PlacesActions
import com.nothomealone.location.places.PlacesContent
import com.nothomealone.location.places.PlacesUiState
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** The places' list, one place and its form: what their docks do, on their Content with fixed states. */
@OptIn(ExperimentalTestApi::class)
class PlacesScreenTest {
    private val events = mutableListOf<String>()
    private val back = SystemBack()
    private val words = TextFieldState()

    private fun ComposeUiTest.showList(
        uiState: () -> PlacesUiState = { placesState() },
        search: AddPlaceUiState = AddPlaceUiState(),
    ) {
        setContent {
            back.Provide {
                LocationHost {
                    PlacesContent(
                        uiState = uiState(),
                        search = search,
                        searchText = words,
                        meId = "m1",
                        actions =
                            PlacesActions(
                                onOpen = { events += "open $it" },
                                search = AddPlaceActions(onPickOnMap = { events += "pick" }, onRetry = { events += "retry" }),
                            ),
                    )
                }
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.showPlace(uiState: PlaceUiState) {
        setContent {
            LocationHost {
                PlaceContent(
                    uiState = uiState,
                    map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                    canSetUpMap = false,
                    renderers = plainRenderers,
                    actions =
                        PlaceActions(
                            onOpenPlaces = { events += "places" },
                            onOpenInMaps = { events += "maps" },
                            onLeave = { id, on -> events += "leave $id $on" },
                        ),
                )
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.showForm(
        uiState: PlaceFormUiState,
        name: String,
        picking: Boolean = false,
        renderers: FamilyMapRenderers = plainRenderers,
    ) {
        setContent {
            back.Provide {
                LocationHost {
                    PlaceFormContent(
                        uiState = uiState,
                        name = TextFieldState(name),
                        map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                        renderers = renderers,
                        startsPicking = picking,
                        actions =
                            PlaceFormActions(
                                onBack = { events += "back" },
                                onRetryMap = { events += "retry map" },
                                onSpotPicked = { events += "spot $it" },
                                onSave = { events += "save" },
                            ),
                    )
                }
            }
        }
        waitForIdle()
    }

    private val school = LocationStates.school
    private val editSchool =
        PlaceFormUiState(
            editing = true,
            place = LoadState.Content(school, LocationStates.LOADED_AT),
            start = school.centre,
            centre = school.centre,
            icon = school.icon,
            original = PlaceFormValues(school.name, school.centre, school.radiusMeters, school.icon),
        )

    @Test
    fun whatIsTypedGoesOnToTheSearch() =
        runComposeUiTest {
            showList()
            onNode(hasSetTextAction()).performTextInput("sch")
            waitFor(hasText("150 m around"))
            onNode(hasText("Add \"sch\" as a place")).performClick()
            waitFor(hasText("Pick it on the map"))

            assertEquals("sch", "${words.text}")
            onNode(hasText("Pick it on the map")).performClick()
            assertEquals(listOf("pick"), events)
        }

    @Test
    fun theSearchClosesOnceTheMembersOwnPlaceIsThere() =
        runComposeUiTest {
            var state by mutableStateOf(placesState())
            showList({ state }, AddPlaceUiState(words = "orlik", results = AddressResults.Failed))
            onNode(hasContentDescription("Add a place")).performClick()
            waitFor(hasText("Try again"))
            onNode(hasText("Try again")).performClick()
            assertEquals(listOf("retry"), events)

            state = placesState(LocationStates.places + LocationStates.home.copy(id = "p-new", name = "Orlik"))
            waitForIdle()

            onNode(hasText("Pick it on the map")).assertDoesNotExist()
            onNode(hasText("Orlik")).assertExists()
        }

    @Test
    fun someoneWhoMayOnlyLookFindsButDoesntAdd() =
        runComposeUiTest {
            showList({ placesState().copy(canEdit = false) })
            onNode(hasContentDescription("Add a place")).assertDoesNotExist()

            onNode(hasSetTextAction()).performTextInput("zoo")

            waitFor(hasText("No place has that name."))
            onNode(hasText("Add \"zoo\" as a place")).assertDoesNotExist()
        }

    @Test
    fun theFoldedPanelOpensToTheAlerts() =
        runComposeUiTest {
            showPlace(schoolState())
            onNode(hasText("4 alerts on")).performClick()
            waitFor(hasTestTag("location-alert-m4-leave"))
            onNode(hasTestTag("location-alert-m4-leave")).performClick()

            assertEquals(listOf("leave m4 true"), events)
        }

    @Test
    fun someoneWhoMayOnlyLookOpensThePlaceInMaps() =
        runComposeUiTest {
            val state = schoolState()
            val details = (state.place as LoadState.Content<PlaceDetails?>).data!!.copy(mayEdit = false, mayDelete = false)
            showPlace(state.copy(place = LoadState.Content(details, LocationStates.LOADED_AT)))
            onNode(hasText("Edit the place")).assertDoesNotExist()
            onNode(hasText("Open in maps")).performClick()

            onNode(hasContentDescription("More options")).performClick()
            waitFor(hasText("Show only the map"))
            onNode(hasText("Delete the place")).assertDoesNotExist()
            assertEquals(listOf("maps"), events)
        }

    @Test
    fun aPlaceThatIsGoneLeadsToTheOthers() =
        runComposeUiTest {
            showPlace(PlaceUiState(place = LoadState.Content(null, LocationStates.LOADED_AT)))
            onNode(hasText("This place is gone")).assertExists()
            onNode(hasText("Back to places")).performClick()
            assertEquals(listOf("places"), events)
        }

    @Test
    fun backAsksBeforeChangesGo() =
        runComposeUiTest {
            showForm(editSchool, name = "Ola's school")
            runOnUiThread { back.press() }
            waitFor(hasText("Discard your changes?"))
            assertEquals(emptyList(), events)

            onNode(hasText("Discard the changes")).performClick()
            assertEquals(listOf("back"), events)
        }

    @Test
    fun withoutChangesBackLeaves() =
        runComposeUiTest {
            showForm(editSchool, name = "School")
            runOnUiThread { back.press() }
            assertEquals(listOf("back"), events)
        }

    @Test
    fun thePinIsMovedAndItsSpotUsed() =
        runComposeUiTest {
            showForm(editSchool, name = "School")
            onNode(hasText("Move the pin")).performClick()
            waitFor(hasTestTag("location-place-pin"))
            runOnUiThread { back.press() }
            waitFor(hasText("Move the pin"))
            assertEquals(emptyList(), events)

            onNode(hasText("Move the pin")).performClick()
            waitFor(hasText("Use this spot"))
            onNode(hasText("Use this spot")).performClick()

            waitFor(hasText("Save the changes"))
            assertEquals(listOf("spot ${school.centre}"), events)
        }

    /** A family's first place with nobody on the map: the map's own first view is no spot to use. */
    @Test
    fun withNowhereToStartTheMapHasToMoveFirst() =
        runComposeUiTest {
            showForm(PlaceFormUiState(original = PlaceFormValues("", null, 150, school.icon)), name = "", picking = true)
            onNode(hasText("Use this spot")).assertIsNotEnabled()

            runOnUiThread { back.press() }
            assertEquals(listOf("back"), events)
        }

    @Test
    fun aMapThatFailedIsTriedAgainAndTheFormStillSaves() =
        runComposeUiTest {
            showForm(editSchool, name = "School", renderers = failingRenderers)
            onNode(hasText("Try again")).performClick()
            waitForIdle()
            onNode(hasText("Save the changes")).performClick()
            assertEquals(listOf("retry map", "save"), events)
        }
}
