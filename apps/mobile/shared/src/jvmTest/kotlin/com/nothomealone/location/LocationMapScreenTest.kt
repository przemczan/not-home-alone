package com.nothomealone.location

import androidx.compose.runtime.getValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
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
import com.nothomealone.location.ui.map.LocationMapActions
import com.nothomealone.location.ui.map.LocationMapContent
import com.nothomealone.location.ui.map.LocationMapViewModel
import com.nothomealone.ui.components.SheetStop
import com.nothomealone.ui.components.hasRole
import com.nothomealone.waitFor
import kotlinx.coroutines.flow.flowOf
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * The Map tab's own behaviour (design 1.1, 1.2 and 2.3, location-fixes 1.1 to 1.5), on its Content wired to a view model
 * on a fake repository.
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
    ) {
        val repository = FakeLocationRepository(members = members)
        val model = LocationMapViewModel(repository, MapWatching(repository, AppScope()), flowOf(null))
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
                        whoSeesYou = listOf("Tomek", "Ewa"),
                        initialStop = stop,
                    )
                }
            }
        }
        waitForIdle()
    }

    /** The sheet's handle at [stop], as screen readers name it. */
    private fun handleAt(stop: String) = hasContentDescription("Sheet, $stop.", substring = true) and hasRole(Role.Button)

    @Test
    fun aChipOpensTheMembersCardAtTheMiddleStopAndItsHistory() =
        runComposeUiTest {
            showMap()

            onNode(hasTestTag("location-chip-m3")).performClick()
            waitFor(hasTestTag("location-card-m3"))
            waitFor(handleAt("middle stop"))
            onNode(hasText("near Chmielna")).assertExists()

            onNode(hasTestTag("location-card-history")).performClick()
            assertEquals(listOf("history m3"), events)
        }

    @Test
    fun closingTheCardGoesBackToTheStopItCameFrom() =
        runComposeUiTest {
            showMap()
            onNode(hasTestTag("location-chip-m2")).performClick()
            waitFor(hasTestTag("location-card-m2"))
            waitFor(handleAt("middle stop"))

            onNode(hasTestTag("location-card-close")).performClick()

            waitUntil(timeoutMillis = 5_000) { onAllNodes(hasTestTag("location-card-m2")).fetchSemanticsNodes().isEmpty() }
            waitFor(handleAt("lowest stop"))
            onNode(hasTestTag("location-chips")).assertExists()
        }

    @Test
    fun systemBackClosesTheCard() =
        runComposeUiTest {
            showMap(stop = SheetStop.Middle)
            onNode(hasTestTag("location-member-m2")).performClick()
            waitFor(hasTestTag("location-card-m2"))

            runOnUiThread { back.press() }

            waitUntil(timeoutMillis = 5_000) { onAllNodes(hasTestTag("location-card-m2")).fetchSemanticsNodes().isEmpty() }
            onNode(hasTestTag("location-members")).assertExists()
        }

    @Test
    fun tappingAMarkerOpensTheMembersCard() =
        runComposeUiTest {
            showMap()

            onNode(
                hasText("J") and hasClickAction() and hasAnyAncestor(hasTestTag("location-map")),
            ).performSemanticsAction(SemanticsActions.OnClick)

            waitFor(hasTestTag("location-card-m4"))
        }

    @Test
    fun yourChipOpensYourOwnCardWithWhoSeesYouAndYourSharing() =
        runComposeUiTest {
            showMap()

            onNode(hasTestTag("location-chip-m1")).performClick()

            waitFor(hasTestTag("location-card-you"))
            onNode(hasText("Tomek and Ewa see you.", substring = true)).assertExists()
            onNode(hasTestTag("location-card-locate")).assertDoesNotExist()
            onNode(hasTestTag("location-card-history")).assertDoesNotExist()
            onNode(hasTestTag("location-card-your-sharing")).performClick()
            assertEquals(listOf("share"), events)
        }

    @Test
    fun nobodySharingInvitesTheMemberToShareTheirOwn() =
        runComposeUiTest {
            showMap(members = emptyList(), stop = SheetStop.Middle)

            onNode(hasText("Share my location")).performClick()

            assertEquals(listOf("share"), events)
        }
}
