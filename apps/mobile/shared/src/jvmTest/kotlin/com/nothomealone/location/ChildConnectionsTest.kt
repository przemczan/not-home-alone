package com.nothomealone.location

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.connections.ChildConnectionsRows
import com.nothomealone.location.connections.ConnectionsChoiceUiState
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.data.UnknownBecause
import kotlin.test.Test
import kotlin.test.assertEquals

/** Whether connections may know which places a Child without control is at, on the Child's page. */
@OptIn(ExperimentalTestApi::class)
class ChildConnectionsTest {
    private val events = mutableListOf<String>()

    private fun loaded(choice: ConnectionsChoice?) = LoadState.Content(choice, LocationStates.LOADED_AT)

    private fun ComposeUiTest.show(
        uiState: ConnectionsChoiceUiState,
        oneSwitch: Boolean = false,
    ) {
        setContent {
            LocationHost {
                ChildConnectionsRows(uiState, "Ola", oneSwitch, onChange = { events += "change $it" }, onRetry = { events += "retry" })
            }
        }
        waitForIdle()
    }

    @Test
    fun theSwitchChangesItAndSaysWhatIsTold() =
        runComposeUiTest {
            show(ConnectionsChoiceUiState(loaded(LocationStates.annaKnown)))

            onNode(hasText("learn whether Ola is at one of these places: Home, School.", substring = true)).assertExists()
            onNode(hasText("Right now they're told: at Home")).assertExists()
            onNode(hasTestTag("location-child-connections")).performClick()

            assertEquals(listOf("change false"), events)
        }

    @Test
    fun withTheOneSwitchItSpeaksOfIntegrationsAndOnlyWhileOneAsks() {
        runComposeUiTest {
            show(ConnectionsChoiceUiState(loaded(LocationStates.annaKnown)), oneSwitch = true)

            onNode(hasText("Share Ola's places with integrations")).assertExists()
            onNode(
                hasText("They learn only whether Ola is at one of these places: Home, School. Ola sees", substring = true),
            ).assertExists()
            onNode(hasTestTag("location-child-connections")).performClick()

            assertEquals(listOf("change false"), events)
        }
        runComposeUiTest {
            show(ConnectionsChoiceUiState(loaded(LocationStates.annaKnown.copy(connections = emptyList()))), oneSwitch = true)

            onNode(hasTestTag("location-child-connections")).assertDoesNotExist()
        }
    }

    @Test
    fun aChangeThatCouldntBeSavedAndWhyItIsUnknownAreSaid() =
        runComposeUiTest {
            val choice = LocationStates.annaKnown.copy(unknownBecause = UnknownBecause.LocationOff)
            show(ConnectionsChoiceUiState(loaded(choice), failure = IllegalStateException("offline")))

            onNode(hasText("That couldn't be saved, so it's still on. Try again.")).assertExists()
            onNode(hasText("Location is off on Ola's phone")).assertExists()
        }

    /** A Child who decides alone, and an older server, have no such choice. */
    @Test
    fun withoutSuchAChoiceNothingShows() =
        runComposeUiTest {
            show(ConnectionsChoiceUiState(loaded(null)))

            onNode(hasText("Location")).assertDoesNotExist()
        }

    @Test
    fun whatCouldntLoadIsTriedAgain() =
        runComposeUiTest {
            show(ConnectionsChoiceUiState(LoadState.Error(IllegalStateException("offline"))))

            onNode(hasText("Try again")).performClick()
            waitForIdle()

            assertEquals(listOf("retry"), events)
        }
}
