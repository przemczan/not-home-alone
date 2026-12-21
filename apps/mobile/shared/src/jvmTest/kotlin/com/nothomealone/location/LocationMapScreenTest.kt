package com.nothomealone.location

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.SystemBack
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.location.data.MapWatching
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.places.LocationPlacesActions
import com.nothomealone.location.places.PlaceActions
import com.nothomealone.location.places.PlaceCardContent
import com.nothomealone.location.places.PlacesSheetListContent
import com.nothomealone.location.ui.map.LocationMapActions
import com.nothomealone.location.ui.map.LocationMapContent
import com.nothomealone.location.ui.map.LocationMapSlots
import com.nothomealone.location.ui.map.LocationMapViewModel
import com.nothomealone.modules.ModulePermission
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.SheetStop
import com.nothomealone.ui.components.hasRole
import com.nothomealone.waitFor
import kotlinx.coroutines.flow.flowOf
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * The one map's own behaviour (docs/location/design/redesign.html B.1 to B.4), on its Content wired to a view model on
 * a fake repository, with stand-ins for the capsule and Your location, and the Places list and a place's card drawn from
 * fixed states.
 *
 * A card opens and closes through the view model's state, updated on viewModelScope, which waitForIdle doesn't wait
 * for: each step waits for the card, or for it to go, instead.
 */
@OptIn(ExperimentalTestApi::class)
class LocationMapScreenTest {
    private val events = mutableListOf<String>()
    private val back = SystemBack()

    private fun ComposeUiTest.showMap(
        members: List<MemberOnMap> = LocationStates.sharing,
        stop: SheetStop = SheetStop.Lowest,
        placeId: String? = null,
        placeAdded: Boolean = false,
        yourLocationOpen: Boolean = false,
    ) {
        val repository = FakeLocationRepository(members = members)
        val model = LocationMapViewModel(repository, MapWatching(repository, AppScope()), flowOf(null), flowOf(ModulePermission.Edit))
        setContent {
            val uiState by model.uiState.collectAsStateWithLifecycle()
            back.Provide {
                LocationHost {
                    LocationMapContent(
                        uiState = uiState,
                        map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                        canSetUpMap = false,
                        now = LocationStates.NOW,
                        renderers = plainRenderers,
                        actions =
                            LocationMapActions(
                                onSelect = model::select,
                                onOpenPlace = model::openPlace,
                                onOpenHistory = { events += "history $it" },
                                onCheckIn = { events += "check in" },
                            ),
                        slots =
                            LocationMapSlots(
                                capsule = { onClick, modifier -> Button("Capsule", onClick, modifier.testTag("capsule")) },
                                yourLocation = { _, onTurnedOff ->
                                    Button("Off", { onTurnedOff { events += "undo" } }, Modifier.testTag("your-location"))
                                },
                                places = { modifier ->
                                    PlacesSheetListContent(placesState(), LocationPlacesActions(onOpen = model::openPlace), modifier)
                                },
                                placeCard = { _, modifier ->
                                    PlaceCardContent(
                                        schoolState(),
                                        PlaceActions(onBack = { model.openPlace(null) }),
                                        modifier.fillMaxWidth(),
                                    )
                                },
                            ),
                        timeZone = TimeZone.UTC,
                        initialStop = stop,
                        placeId = placeId,
                        placeAdded = placeAdded,
                        yourLocationOpen = yourLocationOpen,
                    )
                }
            }
        }
        waitForIdle()
    }

    /** The sheet's handle at [stop], as screen readers name it. */
    private fun handleAt(stop: String) = hasContentDescription("Sheet, $stop.", substring = true) and hasRole(Role.Button)

    /**
     * Moves the paused clock a frame at a time until [matcher] shows, as the view model's state comes on its own
     * thread, so a snackbar's own time hardly runs meanwhile.
     */
    private fun ComposeUiTest.stepUntil(matcher: SemanticsMatcher) =
        waitUntil(timeoutMillis = 5_000) {
            mainClock.advanceTimeByFrame()
            onAllNodes(matcher).fetchSemanticsNodes().isNotEmpty()
        }

    private fun ComposeUiTest.waitUntilGone(tag: String) =
        waitUntil(timeoutMillis = 5_000) { onAllNodes(hasTestTag(tag)).fetchSemanticsNodes().isEmpty() }

    @Test
    fun aChipOpensThePersonsCardAtTheMiddleStopWithoutCheckIn() =
        runComposeUiTest {
            showMap()
            onNode(hasTestTag("location-check-in")).assertExists()

            onNode(hasTestTag("location-chip-m2")).performClick()
            waitFor(hasTestTag("location-card-m2"))
            waitFor(handleAt("middle stop"))

            onNode(hasText("At School")).assertExists()
            onNode(hasText("You get an alert when Ola arrives at or leaves School.", substring = true)).assertExists()
            onNode(hasTestTag("location-check-in")).assertDoesNotExist()
            onNode(hasTestTag("capsule")).assertExists()
            onNode(hasTestTag("location-card-history")).performClick()
            assertEquals(listOf("history m2"), events)
        }

    @Test
    fun closingTheCardGoesBackToTheStopItCameFrom() =
        runComposeUiTest {
            showMap()
            onNode(hasTestTag("location-chip-m3")).performClick()
            waitFor(hasTestTag("location-card-m3"))
            waitFor(handleAt("middle stop"))

            onNode(hasTestTag("location-card-close")).performClick()

            waitUntilGone("location-card-m3")
            waitFor(handleAt("lowest stop"))
            onNode(hasTestTag("location-chips")).assertExists()
        }

    @Test
    fun systemBackClosesTheCard() =
        runComposeUiTest {
            showMap(stop = SheetStop.Middle)
            onNode(hasTestTag("location-member-m3")).performClick()
            waitFor(hasTestTag("location-card-m3"))

            runOnUiThread { back.press() }

            waitUntilGone("location-card-m3")
            onNode(hasTestTag("location-members")).assertExists()
        }

    @Test
    fun tappingAMarkerOpensThePersonsCard() =
        runComposeUiTest {
            showMap()

            onNode(
                hasText("J") and hasClickAction() and hasAnyAncestor(hasTestTag("location-map")),
            ).performSemanticsAction(SemanticsActions.OnClick)

            waitFor(hasTestTag("location-card-m4"))
        }

    @Test
    fun theSwitchShowsThePlacesAndAPlaceOpensItsCard() =
        runComposeUiTest {
            showMap(stop = SheetStop.Middle)

            onNode(hasText("Places") and hasAnyAncestor(hasTestTag("location-sheet-switch"))).performClick()
            onNode(hasTestTag("location-place-${LocationStates.SCHOOL_ID}")).performClick()

            waitFor(hasTestTag("location-place-card"))
            onNode(hasTestTag("location-check-in")).assertDoesNotExist()
            onNode(hasTestTag("location-sheet-switch")).assertDoesNotExist()
        }

    @Test
    fun theCapsuleOpensYourLocation() =
        runComposeUiTest {
            showMap()

            onNode(hasTestTag("capsule")).performClick()

            waitFor(hasTestTag("your-location"))
        }

    @Test
    fun offInYourLocationClosesItAndOffersUndo() =
        runComposeUiTest {
            showMap(yourLocationOpen = true)
            // The snackbar's own time runs on the test's clock, which moves only as told here.
            mainClock.autoAdvance = false

            onNode(hasTestTag("your-location")).performClick()
            mainClock.advanceTimeBy(SETTLE_MILLIS)
            onNode(hasText("Location off. Nobody sees you.")).assertExists()
            onNode(hasTestTag("your-location")).assertDoesNotExist()
            onNode(hasText("Undo")).performClick()
            mainClock.advanceTimeBy(SETTLE_MILLIS)

            assertEquals(listOf("undo"), events)
        }

    @Test
    fun aPlaceJustAddedOpensItsCardAndSaysSo() =
        runComposeUiTest {
            mainClock.autoAdvance = false
            showMap(placeId = LocationStates.SCHOOL_ID, placeAdded = true)

            stepUntil(hasTestTag("location-place-card"))
            stepUntil(hasText("School added. The whole family sees it."))
        }

    @Test
    fun nobodySharingInvitesTheMemberToShareTheirOwn() =
        runComposeUiTest {
            showMap(members = emptyList(), stop = SheetStop.Middle)

            onNode(hasText("Share my location")).performClick()

            waitFor(hasTestTag("your-location"))
        }

    private companion object {
        /** Long enough for a sheet to close and a snackbar to come in, well under its own time on screen. */
        const val SETTLE_MILLIS = 1_000L
    }
}
