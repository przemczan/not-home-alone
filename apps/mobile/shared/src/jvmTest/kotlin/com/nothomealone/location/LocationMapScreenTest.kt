package com.nothomealone.location

import androidx.compose.runtime.getValue
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasClickAction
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
import com.nothomealone.location.ui.map.LocationMapActions
import com.nothomealone.location.ui.map.LocationMapContent
import com.nothomealone.location.ui.map.LocationMapViewModel
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals

/** The Map tab's own behaviour (design 1.1, 1.2 and 2.3), on its Content wired to a view model on a fake repository. */
@OptIn(ExperimentalTestApi::class)
class LocationMapScreenTest {
    private val events = mutableListOf<String>()
    private val back = SystemBack()

    private fun ComposeUiTest.showMap(members: List<MemberOnMap> = LocationStates.sharing) {
        val repository = FakeLocationRepository(members = members)
        val model = LocationMapViewModel(repository, MapWatching(repository, AppScope()))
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
                                onOpenHistory = { events += "history $it" },
                                onShareMyLocation = { events += "share" },
                            ),
                        timeZone = TimeZone.UTC,
                    )
                }
            }
        }
        waitForIdle()
    }

    @Test
    fun tappingAMemberOpensTheirCardAndItsHistory() =
        runComposeUiTest {
            showMap()

            onNode(hasTestTag("location-member-m3")).performClick()
            waitForIdle()
            onNode(hasTestTag("location-card-m3")).assertExists()
            onNode(hasText("near Chmielna")).assertExists()

            onNode(hasTestTag("location-card-history")).performClick()
            assertEquals(listOf("history m3"), events)
        }

    @Test
    fun closingTheCardGoesBackToTheList() =
        runComposeUiTest {
            showMap()
            onNode(hasTestTag("location-member-m2")).performClick()
            waitForIdle()

            onNode(hasTestTag("location-card-close")).performClick()
            waitForIdle()

            onNode(hasTestTag("location-card-m2")).assertDoesNotExist()
            onNode(hasTestTag("location-members")).assertExists()
        }

    @Test
    fun systemBackClosesTheCard() =
        runComposeUiTest {
            showMap()
            onNode(hasTestTag("location-member-m2")).performClick()
            waitForIdle()

            runOnUiThread { back.press() }
            waitForIdle()

            onNode(hasTestTag("location-card-m2")).assertDoesNotExist()
            onNode(hasTestTag("location-members")).assertExists()
        }

    @Test
    fun tappingAMarkerOpensTheMembersCard() =
        runComposeUiTest {
            showMap()

            onNode(
                hasText("J") and hasClickAction() and hasAnyAncestor(hasTestTag("location-map")),
            ).performSemanticsAction(SemanticsActions.OnClick)
            waitForIdle()

            onNode(hasTestTag("location-card-m4")).assertExists()
        }

    @Test
    fun nobodySharingInvitesTheMemberToShareTheirOwn() =
        runComposeUiTest {
            showMap(members = emptyList())

            onNode(hasText("Share my location")).performClick()

            assertEquals(listOf("share"), events)
        }
}
