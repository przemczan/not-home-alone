package com.nothomealone.location

import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.MapFocus
import com.nothomealone.location.sharing.LocationSharingActions
import com.nothomealone.location.ui.map.LocateStep
import com.nothomealone.location.ui.map.LocationMapActions
import com.nothomealone.location.ui.map.LocationMapContent
import com.nothomealone.location.ui.map.LocationMapUiState
import com.nothomealone.location.ui.map.LocationMemberActions
import com.nothomealone.location.ui.map.LocationMemberContent
import com.nothomealone.location.ui.map.MapPanelsUiState
import com.nothomealone.location.ui.map.MemberLocate
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.waitFor
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertTrue

/**
 * The family map's and a person's own behaviour (docs/mobile-app/ui-guidelines.md, section 5), on their Content with
 * fixed states.
 */
@OptIn(ExperimentalTestApi::class)
class LocationMapScreenTest {
    private val events = mutableListOf<String>()
    private val back = SystemBack()

    private fun ComposeUiTest.showMap(
        members: List<MemberOnMap> = LocationStates.sharing,
        settings: SharingSettings = LocationStates.annasSharing,
        offlineStatus: ScreenStatus? = null,
        locationOff: Boolean = false,
        renderers: FamilyMapRenderers = plainRenderers,
    ) {
        setContent {
            back.Provide {
                LocationHost {
                    LocationMapContent(
                        uiState = mapState(members),
                        map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                        panelsUiState = MapPanelsUiState(sharingState(settings), locationOff = locationOff),
                        canSetUpMap = false,
                        now = LocationStates.NOW,
                        renderers = renderers,
                        actions =
                            LocationMapActions(
                                onRetryMap = { events += "retry map" },
                                onFix = { events += "fix $it" },
                                onOpenMember = { events += "open $it" },
                                onOpenPlaces = { events += "places" },
                                sharing = LocationSharingActions(onTurnOn = { events += "share" }),
                                onCheckIn = { events += "check in" },
                            ),
                        timeZone = TimeZone.UTC,
                        offlineStatus = offlineStatus,
                    )
                }
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.showMember(
        memberId: String,
        uiState: LocationMapUiState = mapState(),
        renderers: FamilyMapRenderers = plainRenderers,
    ) = showMember(memberId, { uiState }, renderers)

    private fun ComposeUiTest.showMember(
        memberId: String,
        uiState: () -> LocationMapUiState,
        renderers: FamilyMapRenderers = plainRenderers,
    ) {
        setContent {
            LocationHost {
                LocationMemberContent(
                    memberId = memberId,
                    uiState = uiState(),
                    map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                    canSetUpMap = false,
                    now = LocationStates.NOW,
                    renderers = renderers,
                    actions =
                        LocationMemberActions(
                            onBack = { events += "back" },
                            onRefresh = { events += "refresh" },
                            onLocate = { events += "locate" },
                            onOpenHistory = { events += "history" },
                            onOpenPlace = { events += "place $it" },
                            onMessage = { events += "message" },
                        ),
                    timeZone = TimeZone.UTC,
                )
            }
        }
        waitForIdle()
    }

    @Test
    fun thePanelOpensToTheListAndBackFoldsIt() =
        runComposeUiTest {
            showMap()
            onNode(hasTestTag("location-people-line")).assertExists()

            onNode(hasContentDescription("Open the panel")).performClick()
            waitFor(hasTestTag("location-member-m3"))
            onNode(hasTestTag("location-member-m3")).performClick()
            assertEquals(listOf("open m3"), events)

            runOnUiThread { back.press() }
            waitFor(hasTestTag("location-people-line"))
        }

    @Test
    fun theMovingChipNarrowsTheListToThoseWhoMove() =
        runComposeUiTest {
            // Six people, one of them moving: enough for the chips.
            val more = LocationStates.atSchool.last()
            val tomek = LocationStates.sharing[1]
            showMap(
                LocationStates.sharing.filterNot { it.member.id == "m3" } +
                    tomek.copy(latest = tomek.latest?.copy(moving = true)) +
                    (1..3).map { more.copy(member = more.member.copy(id = "more-$it")) },
            )

            onNode(hasContentDescription("Open the panel")).performClick()
            waitFor(hasText("Moving 1"))
            onNode(hasText("near Chmielna · moving", substring = true, ignoreCase = true)).assertExists()
            onNode(hasText("Moving 1")).performClick()
            waitForIdle()
            onNode(hasTestTag("location-member-m3")).assertExists()
            onNode(hasTestTag("location-member-m2")).assertDoesNotExist()
        }

    @Test
    fun aMarkerOpensThePerson() =
        runComposeUiTest {
            showMap()

            onNode(
                hasContentDescription("Jan", substring = true) and hasClickAction() and hasAnyAncestor(hasTestTag("location-map")),
            ).performSemanticsAction(SemanticsActions.OnClick)

            assertEquals(listOf("open m4"), events)
        }

    @Test
    fun theWideButtonChecksIn() =
        runComposeUiTest {
            showMap()
            onNode(hasText("Check in")).performClick()
            assertEquals(listOf("check in"), events)
        }

    @Test
    fun offlineTheWideButtonSaysWhenToCheckIn() =
        runComposeUiTest {
            showMap(offlineStatus = ScreenStatus("Offline"))
            onNode(hasText("Check in when you're online")).assertIsNotEnabled()
        }

    @Test
    fun withThePhonesLocationOffTheMapSaysSoAndLeadsToTurnItOn() =
        runComposeUiTest {
            showMap(locationOff = true)

            onNode(hasText("Location is off")).assertExists()
            onNode(hasTestTag("location-map")).assertExists()
            onNode(hasText("Turn on Location")).performClick()

            assertEquals(listOf("fix LocationOff"), events)
        }

    @Test
    fun aMapThatFailedIsDrawnFromScratchOnceItsTilesAreCleared() =
        runComposeUiTest {
            var fails = true
            val renderers =
                renderersThat(onClear = { events += "clear" }) { _, _, onLoadFailed ->
                    LaunchedEffect(Unit) {
                        events += "draw"
                        if (fails) onLoadFailed()
                    }
                }
            showMap(renderers = renderers)
            onNode(hasTestTag("location-map-failed")).assertExists()

            fails = false
            onNode(hasText("Try again")).performClick()
            waitForIdle()

            assertEquals(listOf("clear", "draw", "draw", "retry map"), events.sorted())
            assertTrue(events.lastIndexOf("draw") > events.indexOf("clear"))
            onNode(hasTestTag("location-map-failed")).assertDoesNotExist()
        }

    @Test
    fun theCameraStaysOnAPersonWhoseMarkerVanishes() =
        runComposeUiTest {
            var state by mutableStateOf(mapState())
            var focus: MapFocus? = null
            showMember("m2", { state }, renderersThat { _, shown, _ -> focus = shown })
            val before = focus
            assertIs<MapFocus.On>(before)

            state = mapState(listOf(LocationStates.you, MemberOnMap(LocationStates.ola, SharingState.Paused, null, latest = null)))
            waitForIdle()

            assertEquals<MapFocus?>(before, focus)
        }

    @Test
    fun aSharedMarkerSaysEveryoneThereAndThePlace() =
        runComposeUiTest {
            val ola = LocationStates.sharing.first { it.member.id == "m2" }
            showMap(LocationStates.sharing + ola.copy(member = ola.member.copy(id = "m9", displayName = "Hania")))
            onNode(hasContentDescription("Hania and Ola, School") and hasClickAction()).assertExists()
        }

    @Test
    fun whileOffTheWideButtonSharesAgain() =
        runComposeUiTest {
            showMap(settings = LocationStates.annasSharing.copy(stopped = true))
            onNode(hasText("You're not sharing")).assertExists()
            onNode(hasText("Share my location")).performClick()
            assertEquals(listOf("share"), events)
        }

    @Test
    fun aPersonIsLocatedAndTheirPlaceOpensItsAlerts() =
        runComposeUiTest {
            showMember("m2")

            onNode(hasText("Locate now")).performClick()
            onNode(hasTestTag("location-member-line")).performClick()
            waitFor(hasText("You get an alert when Ola arrives at or leaves School."))
            onNode(hasText("Arrives and leaves")).performClick()

            assertEquals(listOf("locate", "place ${LocationStates.SCHOOL_ID}"), events)
        }

    @Test
    fun aPhoneThatDoesntAnswerIsSaidInASnackbar() =
        runComposeUiTest {
            mainClock.autoAdvance = false
            showMember("m2", mapState().copy(locates = mapOf("m2" to MemberLocate(LocateStep.NoAnswer, LocationStates.NOW))))

            waitUntil(timeoutMillis = 5_000) {
                mainClock.advanceTimeByFrame()
                onAllNodes(hasText("No answer yet from Ola's phone.")).fetchSemanticsNodes().isNotEmpty()
            }
            onNode(hasText("Locate again")).assertExists()
        }

    @Test
    fun someoneWhoDoesntShareIsWrittenToInstead() =
        runComposeUiTest {
            showMember(
                "m2",
                mapState(listOf(LocationStates.you, MemberOnMap(LocationStates.ola, SharingState.NotSharing, null, latest = null))),
            )

            onNode(hasText("Message Ola")).performClick()

            assertEquals(listOf("message"), events)
        }

    @Test
    fun aPersonWhoCouldNotLoadIsTriedAgainFromTheDock() =
        runComposeUiTest {
            showMember("m2", LocationMapUiState(members = LoadState.Error(IllegalStateException("offline"))))

            onNode(hasText("Try again")).performClick()
            waitForIdle()

            assertEquals(listOf("refresh"), events)
        }

    @Test
    fun aPersonWhoIsNoLongerSharedClosesTheirScreen() =
        runComposeUiTest {
            showMember("gone")

            assertEquals(listOf("back"), events)
        }
}
