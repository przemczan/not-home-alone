package com.nothomealone.location

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.testServer
import com.nothomealone.chat.FakeShellNavigator
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.checkin.CheckInViewModel
import com.nothomealone.location.data.LocationSwitch
import com.nothomealone.location.data.LocationSwitchChange
import com.nothomealone.location.phone.LocationAccuracy
import com.nothomealone.location.phone.LocationFix
import com.nothomealone.location.phone.LocationSource
import com.nothomealone.location.phone.ModeRequest
import com.nothomealone.location.setup.FakePhoneSetup
import com.nothomealone.location.setup.PhoneReadiness
import com.nothomealone.location.sharing.YourSharingSources
import com.nothomealone.location.turnon.TurnOnFor
import com.nothomealone.location.turnon.TurnOnModels
import com.nothomealone.location.turnon.TurnOnViewModel
import com.nothomealone.location.ui.today.todayCheckInPanel
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ModulePermission
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.waitFor
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.runBlocking
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Duration

/** Anna checks in from Today while her location is off (docs/location/decisions/0012-one-location-switch.md). */
@OptIn(ExperimentalTestApi::class)
class CheckInWhileOffTest {
    private val repository =
        FakeLocationRepository(sharing = LocationStates.annasSharing.copy(location = LocationSwitch.Off, stopped = true))
    private val navigator = FakeShellNavigator()

    /** Whether Today shows, and not the step pushed over it. */
    private var inView by mutableStateOf(true)

    private val source =
        object : LocationSource {
            override val batches = false

            override fun updates(request: ModeRequest): Flow<List<LocationFix>> = emptyFlow()

            override suspend fun freshFix(
                accuracy: LocationAccuracy,
                timeout: Duration,
            ) = LocationFix(52.2, 21.0, 10.0, LocationStates.NOW)
        }

    private fun ComposeUiTest.sendImHome(phone: PhoneReadiness) {
        val members =
            object : MembersRepository {
                override val members: Flow<LoadState<List<Member>>> =
                    flowOf(LoadState.Content(LocationStates.family, LocationStates.LOADED_AT))
            }
        val session = MutableStateFlow<SessionState>(SessionState.SignedIn(testServer, LocationStates.annaSignedIn, Family("Nowakowie")))
        val edit = flowOf(ModulePermission.Edit)
        val clock =
            object : Clock {
                override fun now() = LocationStates.NOW
            }
        val sharing =
            combine(repository.sharing, members.members, session, edit, ::YourSharingSources).map { it.yourSharing(LocationStates.NOW) }
        val checkIn = CheckInViewModel(repository, members, session, edit, edit, flowOf(true), source, clock)
        val turnOn = TurnOnViewModel(TurnOnModels(repository, sharing, flowOf(0), flowOf(null)), FakePhoneSetup(phone), turnedOn = {})
        setContent {
            LocationHost {
                if (inView) {
                    val snackbar = rememberSnackbarHostState()
                    val panel = todayCheckInPanel(navigator, snackbar, onClosed = {}, checkIn, turnOn)
                    ScreenLayout(title = "Today", dock = { Dock(state = it, panel = panel, snackbar = snackbar) {} }) {}
                }
            }
        }
        waitFor(hasText("I'm home"))
        onNode(hasText("I'm home")).performClick()
        waitFor(hasText("Send “I'm home”"))
        onNode(hasText("Send “I'm home”")).performClick()
        waitForIdle()
        assertTrue(repository.checkIns.isEmpty())
    }

    @Test
    fun turnedOnInThePanelTheCheckInGoes() =
        runComposeUiTest {
            sendImHome(PhoneReadiness())

            onNode(hasText("Turn on and check in")).performClick()

            waitUntil(timeoutMillis = 5_000) { repository.checkIns.isNotEmpty() }
            assertEquals(2, repository.calls.size)
            assertTrue(repository.calls.first().startsWith("changeSwitch On(shareWith=[], "))
        }

    @Test
    fun notNowInThePanelComesBackToTheForm() =
        runComposeUiTest {
            sendImHome(PhoneReadiness())

            onNode(hasText("Not now")).performClick()

            waitFor(hasText("Send “I'm home”"))
            assertTrue(repository.calls.isEmpty())
        }

    @Test
    fun turnedOnInTheStepTheCheckInGoesOnceTodayIsBack() =
        runComposeUiTest {
            goThroughTheStep { repository.changeSwitch(LocationSwitchChange.On(emptyList(), emptyList())) }

            waitUntil(timeoutMillis = 5_000) { repository.checkIns.isNotEmpty() }
        }

    @Test
    fun notNowInTheStepComesBackToTheForm() =
        runComposeUiTest {
            goThroughTheStep {}

            waitFor(hasText("Send “I'm home”"))
            assertTrue(repository.calls.isEmpty())
        }

    /** The step takes Today away while the member answers it with [answer]. */
    private fun ComposeUiTest.goThroughTheStep(answer: suspend () -> Unit) {
        sendImHome(PhoneReadiness(location = false))
        assertEquals(listOf("push ${LocationTurnOnRoute(TurnOnFor.CheckIn(listOf("m3", "m4")))}"), navigator.went)
        inView = false
        waitForIdle()
        runBlocking { answer() }
        assertTrue(repository.checkIns.isEmpty())
        inView = true
        waitForIdle()
    }
}
