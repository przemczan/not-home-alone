package com.nothomealone.location

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.StoredLink
import com.nothomealone.location.checkin.CheckInActions
import com.nothomealone.location.checkin.CheckInPosition
import com.nothomealone.location.checkin.CheckInUiState
import com.nothomealone.location.data.AddressKind
import com.nothomealone.location.data.AddressResult
import com.nothomealone.location.data.AddressSearchSource
import com.nothomealone.location.data.CheckInText
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.phone.LocationFix
import com.nothomealone.location.places.AddressResults
import com.nothomealone.location.places.FoundAddress
import com.nothomealone.location.places.foundPlaces
import com.nothomealone.location.ui.map.LocationMapActions
import com.nothomealone.location.ui.map.LocationMapContent
import com.nothomealone.location.ui.map.MapPanelsUiState
import com.nothomealone.modules.FoundPlaces
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.waitFor
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals

/** Check in's button and panel, and the family places' picker another module's form shows. */
@OptIn(ExperimentalTestApi::class)
class CheckInAndPlacePickerTest {
    private val events = mutableListOf<String>()

    private val found =
        CheckInUiState(
            canCheckIn = true,
            recipients = LoadState.Content(listOf(LocationStates.tomek, LocationStates.jan), LocationStates.LOADED_AT),
            picked = listOf("m3"),
            position = CheckInPosition.Found(LocationFix(52.2, 21.0, 10.0, LocationStates.NOW)),
            mayPostToChat = true,
        )

    private val actions =
        CheckInActions(
            onText = { events += "text $it" },
            onRecipient = { id, picked -> events += "recipient $id $picked" },
            onPostToChat = { events += "chat $it" },
            onSend = { events += "send" },
        )

    private fun ComposeUiTest.showMap(
        checkIn: () -> CheckInUiState,
        offered: () -> Boolean = { true },
    ) {
        setContent {
            LocationHost {
                LocationMapContent(
                    uiState = mapState(),
                    map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                    panelsUiState = MapPanelsUiState(sharingState(), checkIn = checkIn()),
                    canSetUpMap = false,
                    now = LocationStates.NOW,
                    renderers = plainRenderers,
                    actions = LocationMapActions(onCheckIn = if (offered()) ({ events += "open" }) else null, checkIn = actions),
                    timeZone = TimeZone.UTC,
                )
            }
        }
        if (offered()) onNode(hasText("Check in")).performClick()
        waitForIdle()
    }

    @Test
    fun checkInIsTheWideButtonOnlyWhenOffered() =
        runComposeUiTest {
            var offered by mutableStateOf(false)
            showMap({ found }, { offered })
            onNode(hasText("Check in")).assertDoesNotExist()

            offered = true
            waitForIdle()
            onNode(hasText("Check in")).performClick()
            waitFor(hasText("Send “I've arrived”"))

            assertEquals(listOf("open"), events)
        }

    @Test
    fun thePanelSendsTheTextPicked() =
        runComposeUiTest {
            showMap({ found.copy(text = CheckInText.Home) })

            onNode(hasText("Sent with where you are now")).assertExists()
            onNode(hasText("I've left")).performClick()
            onNode(hasTestTag("location-pick-m4")).performClick()
            onNode(hasTestTag("check-in-post-to-chat")).performClick()
            onNode(hasText("Send “I'm home”")).performClick()

            assertEquals(listOf("open", "text Left", "recipient m4 true", "chat true", "send"), events)
        }

    @Test
    fun thePanelWaitsForThePositionAndHidesChatWithoutEditOnIt() =
        runComposeUiTest {
            showMap({ found.copy(position = CheckInPosition.Finding, mayPostToChat = false) })

            onNode(hasText("Finding your position")).assertExists()
            onNode(hasText("Send “I've arrived”")).assertIsNotEnabled()
            onNode(hasTestTag("check-in-post-to-chat")).assertDoesNotExist()
        }

    @Test
    fun thePanelAsksToPickSomeoneAndSaysWhenNobodyCanBeTold() =
        runComposeUiTest {
            var state by mutableStateOf(found.copy(picked = emptyList(), tried = true))
            showMap({ state })
            onNode(hasText("Pick at least one person.")).assertExists()

            state = found.copy(recipients = LoadState.Content(emptyList(), LocationStates.LOADED_AT), picked = emptyList(), tried = true)
            waitForIdle()

            onNode(hasText("Nobody else sees the map yet.")).assertExists()
            onNode(hasText("Pick at least one person.")).assertDoesNotExist()
        }

    @Test
    fun typedWordsFindTheFamilysPlacesAsLinksAndAddressesAsText() =
        runComposeUiTest {
            val address = AddressResult("ul. Homera 4", "Wola", AddressKind.Address, LatLng(52.2, 21.0))
            var found: FoundPlaces? = null
            setContent {
                LocationHost {
                    found =
                        foundPlaces(
                            places = LoadState.Content(LocationStates.places, LocationStates.LOADED_AT),
                            onMap = AddressResults.Shown(AddressSearchSource.MapTiler, listOf(FoundAddress(address, null))),
                            query = "home",
                            onRetry = {},
                        )
                }
            }
            waitForIdle()

            assertEquals(
                listOf("Home" to StoredLink(ModuleKeys.LOCATION, LocationStates.HOME_ID), "ul. Homera 4, Wola" to null),
                found?.places?.map { it.text to it.link },
            )
            // The member is told their words go to someone else's server.
            assertEquals("Searched with MapTiler. What you type is sent to MapTiler.", found?.note)
        }
}
