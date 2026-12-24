package com.nothomealone.location

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.PathPoint
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.ui.history.LocationHistoryActions
import com.nothomealone.location.ui.history.LocationHistoryContent
import com.nothomealone.location.ui.history.LocationHistoryUiState
import com.nothomealone.ui.components.PanelView
import io.ktor.http.Headers
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals

/** Ola's history while she shares with the viewer, and once she stopped; Anna's own, which she may delete. */
@OptIn(ExperimentalTestApi::class)
class LocationHistoryScreenTest {
    private val notShared =
        ApiProblemException(ApiProblem("/problems/not-shared-with-you", "Not shared with you", 403), Headers.Empty)
    private val olasDay = LoadState.Content(LocationStates.olasDay, LocationStates.LOADED_AT)
    private val events = mutableListOf<String>()

    private fun ComposeUiTest.showHistory(
        positions: LoadState<List<PathPoint>> = olasDay,
        isYou: Boolean = false,
        view: PanelView = PanelView.Open,
        renderers: FamilyMapRenderers = plainRenderers,
    ) {
        var asking by mutableStateOf(false)
        val member = if (isYou) LocationStates.anna else LocationStates.ola
        setContent {
            LocationHost {
                LocationHistoryContent(
                    memberId = member.id,
                    uiState =
                        LocationHistoryUiState(
                            today = LocationStates.TODAY,
                            day = LocationStates.TODAY,
                            member = member,
                            positions = positions,
                            historyDays = 7,
                            isYou = isYou,
                            askingToDelete = asking,
                        ),
                    mapUiState = mapState(),
                    map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                    now = LocationStates.NOW,
                    renderers = renderers,
                    actions =
                        LocationHistoryActions(
                            onRefresh = { events += "refresh" },
                            onRetryMap = { events += "retry map" },
                            onDay = { events += "day $it" },
                            onLocate = { events += "locate" },
                            onMessage = { events += "message" },
                            onDeleteHistory = { asking = true },
                            onDeleteHistoryConfirmed = {
                                asking = false
                                events += "deleted"
                            },
                            onDeleteHistoryDismissed = { asking = false },
                        ),
                    timeZone = TimeZone.UTC,
                    initialView = view,
                )
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.openOptions() = onNode(hasContentDescription("More options")).performClick()

    @Test
    fun theDayShowsHerPathAndStepsAndAnotherDayCanBePicked() =
        runComposeUiTest {
            showHistory()

            onNode(hasTestTag("location-history-timeline")).assertExists()
            onNode(hasContentDescription("Ola, selected") and hasClickAction()).assertExists()
            onNode(hasContentDescription("Today, 19 Dec")).assertIsSelected()
            onNode(hasContentDescription("Yesterday, 18 Dec")).performClick()

            assertEquals(listOf("day 2026-12-18"), events)
        }

    @Test
    fun aReloadRefusedAsNotSharedHidesThePathLoadedBefore() =
        runComposeUiTest {
            showHistory(olasDay.copy(staleError = notShared))

            onNode(hasTestTag("location-history-not-shared")).assertExists()
            onNode(hasTestTag("location-history-timeline")).assertDoesNotExist()
            onNode(hasContentDescription("Ola, selected") and hasClickAction()).assertDoesNotExist()
        }

    @Test
    fun yourOwnHistoryIsDeletedOnceTheDockAskedAndTheCrossReturnsToTheOptions() =
        runComposeUiTest {
            showHistory(isYou = true)

            openOptions()
            onNode(hasText("Kept 7 days")).assertExists()
            onNode(hasTestTag("location-delete-history")).performClick()
            waitForIdle()
            onNode(hasContentDescription("Close")).performClick()
            waitForIdle()
            assertEquals(emptyList(), events)

            onNode(hasTestTag("location-delete-history")).performClick()
            waitForIdle()
            onNode(hasText("Delete my history") and hasClickAction()).performClick()
            waitForIdle()

            assertEquals(listOf("deleted"), events)
            onNode(hasTestTag("location-delete-history")).assertDoesNotExist()
        }

    @Test
    fun someoneElsesHistoryOffersLocateNowAndAMessageButNoDelete() =
        runComposeUiTest {
            showHistory()

            onNode(hasText("Locate now")).performClick()
            openOptions()
            onNode(hasTestTag("location-delete-history")).assertDoesNotExist()
            onNode(hasText("Message Ola")).performClick()
            waitForIdle()

            assertEquals(listOf("locate", "message"), events)
        }

    @Test
    fun aDayOrAMapThatCouldNotLoadIsTriedAgainFromTheDock() =
        runComposeUiTest {
            showHistory(LoadState.Error(IllegalStateException("offline")), renderers = failingRenderers)

            onNode(hasText("Try again")).performClick()
            waitForIdle()

            assertEquals(listOf("retry map", "refresh"), events)
        }
}
