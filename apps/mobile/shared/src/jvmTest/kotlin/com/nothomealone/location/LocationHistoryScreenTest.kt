package com.nothomealone.location

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.PathPoint
import com.nothomealone.location.ui.history.LocationHistoryActions
import com.nothomealone.location.ui.history.LocationHistoryContent
import com.nothomealone.location.ui.history.LocationHistoryUiState
import io.ktor.http.Headers
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals

/** Ola's history (design 1.4) while she shares with the viewer, and once she stopped; Anna's own, which she may delete. */
@OptIn(ExperimentalTestApi::class)
class LocationHistoryScreenTest {
    private val notShared =
        ApiProblemException(ApiProblem("/problems/not-shared-with-you", "Not shared with you", 403), Headers.Empty)
    private val events = mutableListOf<String>()

    private fun ComposeUiTest.showHistory(
        positions: LoadState<List<PathPoint>>,
        isYou: Boolean = false,
    ) {
        var asking by mutableStateOf(false)
        setContent {
            LocationHost {
                LocationHistoryContent(
                    uiState =
                        LocationHistoryUiState(
                            today = LocationStates.TODAY,
                            day = LocationStates.TODAY,
                            member = if (isYou) LocationStates.anna else LocationStates.ola,
                            positions = positions,
                            historyDays = 7,
                            isYou = isYou,
                            askingToDelete = asking,
                        ),
                    map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                    renderers = plainRenderers,
                    actions =
                        LocationHistoryActions(
                            onDeleteHistory = { asking = true },
                            onDeleteHistoryConfirmed = { events += "deleted" },
                        ),
                    timeZone = TimeZone.UTC,
                )
            }
        }
        waitForIdle()
    }

    @Test
    fun theDayShowsHerPathAndTimes() =
        runComposeUiTest {
            showHistory(LoadState.Content(LocationStates.olasDay, LocationStates.LOADED_AT))

            onNode(hasTestTag("location-history-timeline")).assertExists()
            onNode(hasText("O") and hasClickAction()).assertExists()
            onNode(hasTestTag("location-history-not-shared")).assertDoesNotExist()
        }

    @Test
    fun aReloadRefusedAsNotSharedHidesThePathLoadedBefore() =
        runComposeUiTest {
            showHistory(LoadState.Content(LocationStates.olasDay, LocationStates.LOADED_AT, staleError = notShared))

            onNode(hasTestTag("location-history-not-shared")).assertExists()
            onNode(hasTestTag("location-history-timeline")).assertDoesNotExist()
            onNode(hasText("O") and hasClickAction()).assertDoesNotExist()
        }

    @Test
    fun onlyYourOwnHistoryOffersDeletingItAfterAConfirm() =
        runComposeUiTest {
            showHistory(LoadState.Content(LocationStates.olasDay, LocationStates.LOADED_AT), isYou = true)

            onNode(hasText("History is kept 7 days.")).assertExists()
            onNode(hasTestTag("location-delete-history")).performClick()
            onNode(hasTestTag("location-delete-history-confirm")).performClick()

            assertEquals(listOf("deleted"), events)
        }

    @Test
    fun anotherMembersHistoryCantBeDeletedHere() =
        runComposeUiTest {
            showHistory(LoadState.Content(LocationStates.olasDay, LocationStates.LOADED_AT))

            onNode(hasTestTag("location-delete-history")).assertDoesNotExist()
        }
}
