package com.nothomealone.location

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.HomeOrAway
import com.nothomealone.location.data.HomeOrAwayChoice
import com.nothomealone.location.data.UnknownBecause
import com.nothomealone.location.homeoraway.HomeOrAwayActions
import com.nothomealone.location.homeoraway.HomeOrAwayUiState
import com.nothomealone.location.sharing.LocationSharingUiState
import com.nothomealone.location.ui.map.LocationMapActions
import com.nothomealone.location.ui.map.LocationMapContent
import com.nothomealone.location.ui.map.MapPanel
import com.nothomealone.location.ui.map.MapPanelsUiState
import com.nothomealone.location.ui.map.rememberMapPanels
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.waitFor
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals

/** Whether connections may know when the member is home, in the map's panels with fixed states. */
@OptIn(ExperimentalTestApi::class)
class HomeOrAwayScreenTest {
    private val events = mutableListOf<String>()

    private fun loaded(choice: HomeOrAwayChoice?) = HomeOrAwayUiState(LoadState.Content(choice, LocationStates.LOADED_AT))

    private fun ComposeUiTest.show(
        homeOrAway: HomeOrAwayUiState,
        panel: MapPanel = MapPanel.HomeOrAway,
        sharing: LocationSharingUiState = sharingState(),
        offline: Boolean = false,
    ) {
        setContent {
            LocationHost {
                LocationMapContent(
                    uiState = mapState(),
                    map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                    panelsUiState = MapPanelsUiState(sharing, homeOrAway = homeOrAway),
                    canSetUpMap = false,
                    now = LocationStates.NOW,
                    renderers = plainRenderers,
                    actions =
                        LocationMapActions(
                            onOpenPlaces = { events += "places" },
                            homeOrAway = HomeOrAwayActions(onChange = { events += "change $it" }, onRetry = { events += "retry" }),
                        ),
                    timeZone = TimeZone.UTC,
                    panels = rememberMapPanels(panel),
                    offlineStatus = if (offline) ScreenStatus("Offline") else null,
                )
            }
        }
        waitForIdle()
    }

    private val viewOnly =
        sharingState().let { state ->
            val sharing = state.sharing as LoadState.Content
            state.copy(sharing = sharing.copy(data = sharing.data.copy(canEdit = false)))
        }

    private fun opensFrom(sharing: LocationSharingUiState) =
        runComposeUiTest {
            show(loaded(LocationStates.annaAway), MapPanel.YourLocation, sharing)

            onNode(hasText("Home or away") and hasText("On")).performScrollTo().performClick()
            waitFor(hasText("Right now they're told: away"))
        }

    @Test
    fun theRowOpensThePanelWhileSharingIsOff() = opensFrom(sharingState(LocationStates.annasSharing.copy(stopped = true)))

    @Test
    fun theRowOpensThePanelForAChildWithoutControl() = opensFrom(sharingState(LocationStates.olasSharing, me = LocationStates.olaSignedIn))

    @Test
    fun theRowOpensThePanelForAMemberWhoOnlyLooks() = opensFrom(viewOnly)

    @Test
    fun anOlderServerShowsNoRow() =
        runComposeUiTest {
            show(loaded(null), MapPanel.YourLocation)

            onNode(hasText("Who sees you")).assertExists()
            onNode(hasText("Home or away")).assertDoesNotExist()
        }

    @Test
    fun theSwitchChangesItAndNamesWhoIsTold() =
        runComposeUiTest {
            show(loaded(LocationStates.annaAway))

            onNode(hasText("Told: Home Assistant and Hall lights.", substring = true)).assertExists()
            onNode(hasTestTag("location-home-or-away")).performClick()

            assertEquals(listOf("change false"), events)
        }

    @Test
    fun withNoHomeItLeadsToThePlaces() =
        runComposeUiTest {
            show(loaded(LocationStates.annaAway.copy(state = HomeOrAway.Unknown, unknownBecause = UnknownBecause.NoHome)))

            onNode(hasText("Choose it under Places")).performClick()
            waitForIdle()

            assertEquals(listOf("places"), events)
        }

    @Test
    fun aChildWithoutControlAndAnyoneOfflineOnlyReadIt() {
        runComposeUiTest {
            show(loaded(LocationStates.annaAway.copy(parentDecides = true)))
            onNode(hasText("A parent decides this for you.", substring = true)).assertExists()
            onNode(hasTestTag("location-home-or-away")).assertDoesNotExist()
        }
        runComposeUiTest {
            show(loaded(LocationStates.annaAway), offline = true)
            onNode(hasText("You can change this once you're back.", substring = true)).assertExists()
            onNode(hasTestTag("location-home-or-away")).assertDoesNotExist()
        }
    }

    @Test
    fun whatCouldntLoadIsTriedAgain() =
        runComposeUiTest {
            show(HomeOrAwayUiState(LoadState.Error(IllegalStateException("offline"))))

            onNode(hasText("Try again")).performClick()
            waitForIdle()

            assertEquals(listOf("retry"), events)
        }
}
