package com.nothomealone.location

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
    ) {
        setContent {
            back.Provide {
                LocationHost {
                    LocationMapContent(
                        uiState = mapState(members),
                        map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                        panelsUiState = MapPanelsUiState(sharingState(settings)),
                        canSetUpMap = false,
                        now = LocationStates.NOW,
                        renderers = plainRenderers,
                        actions =
                            LocationMapActions(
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
    ) {
        setContent {
            LocationHost {
                LocationMemberContent(
                    memberId = memberId,
                    uiState = uiState,
                    map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                    canSetUpMap = false,
                    now = LocationStates.NOW,
                    renderers = plainRenderers,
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
