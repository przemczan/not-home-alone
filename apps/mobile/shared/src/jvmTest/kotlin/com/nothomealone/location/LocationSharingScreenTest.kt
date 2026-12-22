package com.nothomealone.location

import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.setup.SharingSwitchedOn
import com.nothomealone.location.sharing.LocationSharingViewModel
import com.nothomealone.location.sharing.YourLocation
import com.nothomealone.location.sharing.YourLocationCapsuleContent
import com.nothomealone.location.sharing.YourLocationCapsuleState
import com.nothomealone.location.sharing.YourLocationMode
import com.nothomealone.location.sharing.YourLocationNotices
import com.nothomealone.location.sharing.rememberYourLocationState
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ModulePermission
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Instant

/** Your location and its capsule (redesign B.3), wired as in the app to a view model on a fake repository. */
@OptIn(ExperimentalTestApi::class)
class LocationSharingScreenTest {
    private val switchedOnFrom = mutableListOf<ShellNavigator>()
    private val undos = mutableListOf<() -> Unit>()
    private lateinit var repository: FakeLocationRepository
    private lateinit var model: LocationSharingViewModel

    private val shown: SharingSettings
        get() = (repository.sharingState.value as LoadState.Content).data

    private fun ComposeUiTest.showYourLocation(
        sharing: SharingSettings = LocationStates.annasSharing,
        me: SignedInMember = LocationStates.annaSignedIn,
        closed: Boolean = false,
    ) {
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
            LocationHost {
                val switchedOn = SharingSwitchedOn { switchedOnFrom += it }
                if (closed) {
                    // Only what the map keeps while Your location's sheet is closed: its notices, and the capsule
                    // following the settings.
                    model.capsule.collectAsState()
                    YourLocationNotices(
                        navigator = NoNavigation,
                        state = rememberYourLocationState(),
                        open = false,
                        closedSnackbar = rememberSnackbarHostState(),
                        onTurnedOff = { undos += it },
                        viewModel = model,
                        switchedOn = switchedOn,
                    )
                } else {
                    YourLocation(
                        navigator = NoNavigation,
                        onClose = {},
                        onTurnedOff = { undos += it },
                        viewModel = model,
                        switchedOn = switchedOn,
                        mayStop = {},
                    )
                }
            }
        }
        waitForIdle()
    }

    @Test
    fun theCapsuleSaysOnPausedOrOff() =
        runComposeUiTest {
            val seeing = listOf(LocationStates.tomek, LocationStates.ewa)
            val on = YourLocationCapsuleState(YourLocationMode.On, null, seeing, viewOnly = false, now = LocationStates.NOW)
            var state by mutableStateOf(on)
            setContent { LocationHost { YourLocationCapsuleContent(state = state, onClick = {}, timeZone = TimeZone.UTC) } }

            // TalkBack hears the capsule as one button saying both lines.
            onNode(hasContentDescription("Your location is on. Tomek and Ewa see you")).assertExists()

            state = on.copy(mode = YourLocationMode.Paused, pausedUntil = LocationStates.annasPause.pausedUntil)
            waitForIdle()
            onNode(hasContentDescription("Paused until 18:00. Nobody sees you")).assertExists()

            state = on.copy(mode = YourLocationMode.Off)
            waitForIdle()
            onNode(hasContentDescription("Your location is off. Family sees \"Not sharing\"")).assertExists()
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
    fun offTurnsSharingOffAtOnceAndItsUndoPutsThePauseBack() =
        runComposeUiTest {
            showYourLocation(LocationStates.annasPause)

            onNode(hasText("Off")).performClick()
            waitUntil { undos.isNotEmpty() && !model.uiState.value.busy }
            assertTrue(shown.stopped)

            undos.single().invoke()
            waitUntil { !shown.stopped }

            assertEquals(LocationStates.annasPause.pausedUntil, shown.pausedUntil)
        }

    @Test
    fun undoAfterYourLocationClosedStillStartsTheSharing() =
        runComposeUiTest {
            showYourLocation(LocationStates.annasSharing, closed = true)

            runOnIdle { model.onStop() }
            waitUntil { undos.isNotEmpty() && !model.uiState.value.busy }
            undos.single().invoke()
            waitUntil { switchedOnFrom.isNotEmpty() }

            assertEquals(false, shown.stopped)
        }

    @Test
    fun aChildWithoutControlSeesTheStateButNoControl() =
        runComposeUiTest {
            showYourLocation(LocationStates.olasSharing, me = LocationStates.olaSignedIn)

            onNode(hasText("A parent decides this for you")).assertExists()
            onAllNodes(hasTestTag("location-your-mode")).assertCountEquals(0)
            // Anna, a Parent, always sees Ola; Jan, a Child, is Ola's to choose.
            onAllNodes(hasTestTag("location-share-with-m1")).assertCountEquals(0)
            onNode(hasTestTag("location-share-with-m4")).assertExists()
        }

    @Test
    fun whoSeesYouTurnsSomeoneOnAndEndsAShareForAWhile() =
        runComposeUiTest {
            showYourLocation()

            onNode(hasTestTag("location-share-with-m2")).performScrollTo().performClick()
            waitForIdle()
            onNode(hasTestTag("location-share-with-m4")).performScrollTo().performClick()
            waitForIdle()

            assertEquals(listOf("m3", "m5", "m2"), shown.shareWith)
            assertEquals(emptyList(), shown.temporaryShares)
            assertEquals(emptyList(), switchedOnFrom)
        }
}
