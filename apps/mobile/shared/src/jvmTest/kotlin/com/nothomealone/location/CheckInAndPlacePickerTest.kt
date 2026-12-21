package com.nothomealone.location

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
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
import com.nothomealone.location.checkin.CheckInSheet
import com.nothomealone.location.checkin.CheckInUiState
import com.nothomealone.location.data.CheckInText
import com.nothomealone.location.data.Place
import com.nothomealone.location.phone.LocationFix
import com.nothomealone.location.places.PlacePickerField
import com.nothomealone.location.ui.map.LocationMapActions
import com.nothomealone.location.ui.map.LocationMapContent
import com.nothomealone.location.ui.map.LocationMapSlots
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.rememberBottomSheetState
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals

/** Check in's button and sheet (design 5.1), and the family places' picker another module's form shows. */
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

    @Test
    fun checkInFloatsOverTheMapOnlyWhenOffered() =
        runComposeUiTest {
            var offered by mutableStateOf(false)
            setContent {
                LocationHost {
                    LocationMapContent(
                        uiState = mapState(),
                        map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                        canSetUpMap = false,
                        now = LocationStates.NOW,
                        renderers = plainRenderers,
                        actions = LocationMapActions(onCheckIn = if (offered) ({ events += "check in" }) else null),
                        slots = LocationMapSlots(),
                        timeZone = TimeZone.UTC,
                    )
                }
            }
            onNode(hasTestTag("location-check-in")).assertDoesNotExist()

            offered = true
            waitForIdle()
            onNode(hasTestTag("location-check-in")).performClick()

            assertEquals(listOf("check in"), events)
        }

    @Test
    fun theSheetSendsTheTextPicked() =
        runComposeUiTest {
            setContent {
                LocationHost {
                    CheckInSheet(
                        rememberBottomSheetState(BottomSheetValue.Expanded),
                        found.copy(text = CheckInText.Home),
                        actions,
                    )
                }
            }
            waitForIdle()

            onNode(hasText("Sent with your position")).assertExists()
            onNode(hasTestTag("check-in-text-Left")).performClick()
            onNode(hasTestTag("location-chip-m4")).performClick()
            onNode(hasTestTag("check-in-post-to-chat")).performClick()
            onNode(hasText("Send \"I'm home\"")).performClick()

            assertEquals(listOf("text Left", "recipient m4 true", "chat true", "send"), events)
        }

    @Test
    fun theSheetWaitsForThePositionAndHidesChatWithoutEditOnIt() =
        runComposeUiTest {
            setContent {
                LocationHost {
                    CheckInSheet(
                        rememberBottomSheetState(BottomSheetValue.Expanded),
                        found.copy(position = CheckInPosition.Finding, mayPostToChat = false),
                        actions,
                    )
                }
            }
            waitForIdle()

            onNode(hasText("Finding your position…")).assertExists()
            onNode(hasTestTag("check-in-send")).assertIsNotEnabled()
            onNode(hasTestTag("check-in-post-to-chat")).assertDoesNotExist()
        }

    @Test
    fun theSheetAsksToPickSomeoneAndSaysWhenNobodyCanBeTold() =
        runComposeUiTest {
            var state by mutableStateOf(found.copy(picked = emptyList(), tried = true))
            setContent { LocationHost { CheckInSheet(rememberBottomSheetState(BottomSheetValue.Expanded), state, actions) } }
            waitForIdle()
            onNode(hasText("Pick at least one person.")).assertExists()

            state = found.copy(recipients = LoadState.Content(emptyList(), LocationStates.LOADED_AT), picked = emptyList(), tried = true)
            waitForIdle()

            onNode(hasText("Nobody else sees the map yet.")).assertExists()
            onNode(hasText("Pick at least one person.")).assertDoesNotExist()
        }

    @Test
    fun thePickerPicksAPlaceAsALink() =
        runComposeUiTest {
            val picked = mutableListOf<StoredLink?>()
            setContent {
                LocationHost {
                    PlacePickerField(
                        label = "Place",
                        places = LoadState.Content(LocationStates.places, LocationStates.LOADED_AT),
                        value = null,
                        onChange = { picked += it },
                        onRetry = {},
                    )
                }
            }
            onNode(hasText("None")).assertExists()

            onNode(hasTestTag("place-picker")).performClick()
            waitForIdle()
            onNode(hasText("Home")).performClick()

            assertEquals(listOf<StoredLink?>(StoredLink(ModuleKeys.LOCATION, LocationStates.HOME_ID)), picked)
        }

    @Test
    fun thePickerKeepsAPlaceNoLongerListedAndOffersTryAgain() =
        runComposeUiTest {
            var places by mutableStateOf<LoadState<List<Place>>>(
                LoadState.Content(LocationStates.places, LocationStates.LOADED_AT),
            )
            var retried = 0
            setContent {
                LocationHost {
                    PlacePickerField(
                        label = "Place",
                        places = places,
                        value = StoredLink(ModuleKeys.LOCATION, "p-gone"),
                        onChange = {},
                        onRetry = { retried++ },
                    )
                }
            }
            onNode(hasText("A place no longer listed")).assertExists()

            places = LoadState.Error(IllegalStateException("offline"))
            waitForIdle()
            onNode(hasText("Couldn't load the places.")).assertExists()
            onNode(hasTestTag("place-picker-retry")).performClick()
            waitForIdle()

            assertEquals(1, retried)
        }
}
