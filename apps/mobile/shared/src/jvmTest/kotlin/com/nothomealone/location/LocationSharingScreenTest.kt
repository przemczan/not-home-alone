package com.nothomealone.location

import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.connections.ConnectionsActions
import com.nothomealone.location.connections.ConnectionsChoiceViewModel
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.data.UnknownBecause
import com.nothomealone.location.reminders.RemindersUiState
import com.nothomealone.location.reminders.sendingForOwnReminders
import com.nothomealone.location.sharing.LocationSharingActions
import com.nothomealone.location.sharing.LocationSharingViewModel
import com.nothomealone.location.ui.map.LocationMapActions
import com.nothomealone.location.ui.map.LocationMapContent
import com.nothomealone.location.ui.map.MapPanel
import com.nothomealone.location.ui.map.MapPanelsUiState
import com.nothomealone.location.ui.map.SharingNotices
import com.nothomealone.location.ui.map.rememberMapPanels
import com.nothomealone.location.ui.map.stillUsedFor
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ModulePermission
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.waitFor
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Instant

/** The member's own sharing in the map's panels, wired as in the app to a view model on a fake repository. */
@OptIn(ExperimentalTestApi::class)
class LocationSharingScreenTest {
    private val switchedOnFrom = mutableListOf<ShellNavigator>()
    private val usedOwnLocation = mutableListOf<Boolean>()
    private val choices = mutableListOf<String>()
    private val back = SystemBack()
    private lateinit var repository: FakeLocationRepository
    private lateinit var model: LocationSharingViewModel

    private val shown: SharingSettings
        get() = (repository.sharingState.value as LoadState.Content).data

    private fun ComposeUiTest.showYourLocation(
        sharing: SharingSettings = LocationStates.annasSharing,
        me: SignedInMember = LocationStates.annaSignedIn,
        reminders: RemindersUiState = RemindersUiState(),
        connections: ConnectionsChoice? = null,
        panel: MapPanel = MapPanel.YourLocation,
    ) {
        val connectionsRepository = FakeConnectionsChoiceRepository(connections)
        val connectionsModel = ConnectionsChoiceViewModel(connectionsRepository)
        repository = FakeLocationRepository(sharing = sharing)
        val members =
            object : MembersRepository {
                override val members: Flow<LoadState<List<Member>>> =
                    flowOf(LoadState.Content(LocationStates.family, LocationStates.LOADED_AT))
            }
        val clock =
            object : Clock {
                override fun now(): Instant = LocationStates.NOW
            }
        val session = MutableStateFlow<SessionState>(SessionState.SignedIn(testServer, me, Family("Nowakowie")))
        model = LocationSharingViewModel(repository, members, session, flowOf(ModulePermission.Edit), clock, TimeZone.UTC) {}
        setContent {
            back.Provide {
                LocationHost {
                    val uiState by model.uiState.collectAsState()
                    val choice by connectionsModel.uiState.collectAsState()
                    val snackbar = rememberSnackbarHostState()
                    val panels = rememberMapPanels(panel)
                    LocationMapContent(
                        uiState = mapState(),
                        map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                        panelsUiState = MapPanelsUiState(uiState, reminders = reminders, connections = choice),
                        canSetUpMap = false,
                        now = LocationStates.NOW,
                        renderers = plainRenderers,
                        actions =
                            LocationMapActions(
                                sharing =
                                    LocationSharingActions(
                                        onShareWith = model::onShareWith,
                                        onCheckInRecipients = model::onCheckInRecipients,
                                        onPause = model::onPause,
                                        onTurnOn = model::onTurnOn,
                                        onTurnOff = model::onStop,
                                        onStopSharingForAWhile = model::onStopSharingForAWhile,
                                        onUseOwnLocation = { usedOwnLocation += it },
                                    ),
                                onOpenPlaces = { choices += "places" },
                                connections =
                                    ConnectionsActions(
                                        onChange = {
                                            choices += "change $it"
                                            connectionsModel.onChange(it)
                                        },
                                        onOffer = { choices += "offer" },
                                    ),
                            ),
                        timeZone = TimeZone.UTC,
                        snackbar = snackbar,
                        panels = panels,
                    )
                    SharingNotices(
                        NoNavigation,
                        panels,
                        snackbar,
                        model,
                        stillUsedFor = stillUsedFor(reminders, choice),
                        switchedOn = { switchedOnFrom += it },
                    )
                }
            }
        }
        waitForIdle()
    }

    @Test
    fun turningOnAfterOffStartsTheSharing() =
        runComposeUiTest {
            showYourLocation(LocationStates.annasSharing.copy(stopped = true))

            onNode(hasText("On")).performClick()
            waitForIdle()

            assertEquals(false, shown.stopped)
            assertEquals(listOf<ShellNavigator>(NoNavigation), switchedOnFrom)
        }

    @Test
    fun offClosesThePanelAndItsUndoPutsThePauseBack() =
        runComposeUiTest {
            showYourLocation(LocationStates.annasPause)
            // The snackbar's own time would run out while the test waits for idle.
            mainClock.autoAdvance = false

            onNode(hasText("Off")).performClick()
            waitUntil(timeoutMillis = 5_000) {
                mainClock.advanceTimeByFrame()
                onAllNodes(hasText("Undo")).fetchSemanticsNodes().isNotEmpty()
            }
            assertTrue(shown.stopped)

            // Not a touch, which could miss it while it still slides in.
            clickOnUiThread(hasText("Undo") and hasClickAction())
            waitUntil(timeoutMillis = 5_000) {
                mainClock.advanceTimeByFrame()
                !shown.stopped
            }

            assertEquals(LocationStates.annasPause.pausedUntil, shown.pausedUntil)
            mainClock.autoAdvance = true
            waitForIdle()
            onAllNodes(hasTestTag("location-your-mode")).assertCountEquals(0)
        }

    @Test
    fun aPauseUntilThePresetClosesThePanels() =
        runComposeUiTest {
            showYourLocation()

            onNode(hasText("Paused")).performClick()
            waitFor(hasText("Pause until 15:35"))
            onNode(hasText("Until 18:00")).performClick()
            onNode(hasText("Pause until 18:00")).performClick()
            waitFor(hasText("Share again"))

            assertEquals(LocationStates.annasPause.pausedUntil, shown.pausedUntil)
            onAllNodes(hasText("Pause sharing")).assertCountEquals(0)
        }

    @Test
    fun whoSeesYouSavesAtOnceAndBackReturnsToYourLocation() =
        runComposeUiTest {
            showYourLocation()

            onNode(hasText("Who sees you")).performClick()
            waitFor(hasTestTag("location-share-with-m2"))
            onNode(hasTestTag("location-share-with-m2")).performClick()
            waitForIdle()
            onNode(hasTestTag("location-share-with-m4")).performClick()
            waitForIdle()

            assertEquals(listOf("m3", "m5", "m2"), shown.shareWith)
            // Jan saw Anna only for a while.
            assertEquals(emptyList(), shown.temporaryShares)
            runOnUiThread { back.press() }
            waitFor(hasTestTag("location-your-mode"))
        }

    @Test
    fun checkInsGoToAsksBeforeItLosesAChoiceAndSaves() =
        runComposeUiTest {
            showYourLocation()

            onNode(hasText("Check-ins go to")).performScrollTo().performClick()
            waitFor(hasTestTag("location-check-ins-to-m5"))
            onNode(hasTestTag("location-check-ins-to-m5")).performClick()
            waitForIdle()
            runOnUiThread { back.press() }
            waitFor(hasText("Discard the changes"))
            runOnUiThread { back.press() }
            waitFor(hasText("Save"))
            onNode(hasText("Save")).performClick()
            waitFor(hasTestTag("location-your-mode"))

            assertEquals(listOf("m3", "m4", "m5"), shown.checkInRecipients)
        }

    /** Paused or off, the phone goes on sending for them: the header says so, and the switch that ends it is at hand. */
    @Test
    fun whileOffTheOwnRemindersKeepTheirSwitch() =
        runComposeUiTest {
            showYourLocation(LocationStates.annasSharing.copy(stopped = true), reminders = sendingForOwnReminders)
            onNode(hasText("Your phone still sends for 1 reminder. Nobody else sees it.")).assertExists()

            onNode(hasTestTag("location-own-reminders-switch")).performClick()
            waitForIdle()

            assertEquals(listOf(false), usedOwnLocation)
            onNode(hasText("You're not sharing · used for your reminders")).assertExists()
            onAllNodes(hasTestTag("location-your-mode")).assertCountEquals(0)
        }

    @Test
    fun turningOffSaysThatTheLocationIsStillUsed() =
        runComposeUiTest {
            showYourLocation(reminders = sendingForOwnReminders)
            onAllNodes(hasTestTag("location-own-reminders-switch")).assertCountEquals(0)
            // The snackbar's own time would run out while the test waits for idle.
            mainClock.autoAdvance = false

            onNode(hasText("Off")).performClick()

            waitUntil(timeoutMillis = 5_000) {
                mainClock.advanceTimeByFrame()
                onAllNodes(hasText("Nobody sees you. Still used for your reminders.")).fetchSemanticsNodes().isNotEmpty()
            }
        }

    @Test
    fun whileOffConnectionsKeepTheirSwitchWhichGoesBackOnWithoutTheOffer() =
        runComposeUiTest {
            showYourLocation(LocationStates.annasSharing.copy(stopped = true), connections = LocationStates.annaKnown)
            // The header is behind the open panel, so its texts stand as one.
            onNode(hasText("You're not sharing · used for connections"), useUnmergedTree = true).assertExists()

            onNode(hasTestTag("location-connections-switch")).performClick()
            waitForIdle()
            onNode(hasText("Connections no longer know where you are.")).assertExists()
            onNode(hasTestTag("location-connections-switch")).performClick()
            waitForIdle()

            assertEquals(listOf("change false", "change true"), choices)
            onNode(hasText("Your phone still sends for this. Nobody in the family sees it.")).assertExists()
        }

    /** Until it is allowed, an earlier yes covers only what the member shares, so nothing is sent while they pause. */
    @Test
    fun whilePausingAnEarlierYesIsAskedAgain() =
        runComposeUiTest {
            val earlier = LocationStates.annaKnown.copy(withoutSharing = false)
            showYourLocation(connections = earlier, panel = MapPanel.Pause)

            onNode(hasTestTag("location-connections-allow")).performScrollTo().performClick()

            assertEquals(listOf("offer"), choices)
        }

    @Test
    fun whatConnectionsKnowIsTurnedOnInItsOffer() =
        runComposeUiTest {
            showYourLocation(connections = LocationStates.annaKnown.copy(mayKnow = false, withoutSharing = false))

            onNode(hasTestTag("location-connections-row")).performScrollTo().performClick()
            waitFor(hasTestTag("location-connections-switch"))
            onNode(hasTestTag("location-connections-switch")).performClick()

            assertEquals(listOf("offer"), choices)
        }

    @Test
    fun withNoPlaceTickedAParentIsLedToThePlaces() =
        runComposeUiTest {
            val noPlace = LocationStates.annaKnown.copy(places = emptyList(), unknownBecause = UnknownBecause.NoPlaceTicked)
            showYourLocation(connections = noPlace, panel = MapPanel.ConnectionsKnow)

            onNode(hasText("Choose places")).performClick()
            waitForIdle()

            assertEquals(listOf("places"), choices)
        }

    @Test
    fun aChildWithoutControlChoosesOnlyAboutTheOthers() =
        runComposeUiTest {
            showYourLocation(LocationStates.olasSharing, me = LocationStates.olaSignedIn)

            onNode(hasText("A parent decides this for you")).assertExists()
            onAllNodes(hasTestTag("location-your-mode")).assertCountEquals(0)
            // Anna, a Parent, always sees Ola; Jan, a Child, is Ola's to choose.
            onAllNodes(hasTestTag("location-share-with-m1")).assertCountEquals(0)
            onNode(hasTestTag("location-share-with-m4")).assertExists()
        }
}
