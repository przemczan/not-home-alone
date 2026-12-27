package com.nothomealone.notifications.push

import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class PushRegistrarTest {
    private val signedIn = SessionState.SignedIn(testServer, SignedInMember("m1", "Anna Nowak", isAdmin = false), Family("Nowakowie"))
    private val session = MutableStateFlow<SessionState>(SessionState.SignedOut(testServer))
    private val foreground = MutableStateFlow(true)
    private val api = FakePushApi()
    private val connector = FakePushConnector()
    private val permission = FakeNotificationPermission()
    private val devicePreferences = devicePreferencesInMemory()

    private fun TestScope.startRegistrar(): PushRegistrar {
        connector.registrar = null
        val registrar = PushRegistrar(session, api, connector, permission, devicePreferences, backgroundScope)
        connector.registrar = registrar
        registrar.start(foreground)
        runCurrent()
        return registrar
    }

    @Test
    fun registersWithTheServersKeyAndSendsTheFirstEndpoint() =
        runTest {
            val registrar = startRegistrar()

            session.value = signedIn
            runCurrent()

            assertEquals(listOf(VAPID_KEY), connector.registeredWith)
            assertEquals(listOf(FIRST), api.saved)
            assertEquals(PushState.Active(NTFY.packageName, listOf(NTFY)), registrar.state.value)
        }

    @Test
    fun sendsNothingWhenTheServerHoldsTheEndpointAlready() =
        runTest {
            api.serverEndpoint = FIRST.endpoint
            session.value = signedIn
            val registrar = startRegistrar()

            assertEquals(listOf(VAPID_KEY), connector.registeredWith)
            assertEquals(emptyList(), api.saved)
            assertTrue(registrar.state.value is PushState.Active)
        }

    @Test
    fun sendsAChangedEndpointOnTheNextStart() =
        runTest {
            api.serverEndpoint = FIRST.endpoint
            connector.answer = SECOND
            session.value = signedIn

            startRegistrar()

            assertEquals(listOf(SECOND), api.saved)
        }

    @Test
    fun sendsAnEndpointTheDistributorChangesWhileRunning() =
        runTest {
            session.value = signedIn
            val registrar = startRegistrar()

            registrar.onNewEndpoint(SECOND)
            runCurrent()

            assertEquals(listOf(FIRST, SECOND), api.saved)
        }

    @Test
    fun neverRegistersOnASharedDevice() =
        runTest {
            api.sharedDevice = true
            session.value = signedIn

            val registrar = startRegistrar()

            assertEquals(emptyList(), connector.registeredWith)
            assertEquals(emptyList(), api.saved)
            assertEquals(1, connector.unregistered)
            assertEquals(PushState.SharedDevice, registrar.state.value)
        }

    @Test
    fun saysPushIsNotOnThisPlatformWhereTheAppHasNoneAlsoOffline() =
        runTest {
            connector.supported = false
            api.offline = true
            session.value = signedIn

            val registrar = startRegistrar()

            assertEquals(emptyList(), connector.registeredWith)
            assertEquals(PushState.NotOnThisPlatform, registrar.state.value)
        }

    @Test
    fun saysPushNeedsADistributorWhenNoneIsInstalled() =
        runTest {
            connector.installed = emptyList()
            session.value = signedIn

            val registrar = startRegistrar()

            assertEquals(emptyList(), connector.registeredWith)
            assertEquals(PushState.NoDistributor, registrar.state.value)
        }

    @Test
    fun registersOnComingBackToTheFrontWithADistributorInstalledMeanwhile() =
        runTest {
            connector.installed = emptyList()
            session.value = signedIn
            val registrar = startRegistrar()

            foreground.value = false
            runCurrent()
            connector.installed = listOf(NTFY)
            foreground.value = true
            runCurrent()

            assertEquals(listOf(FIRST), api.saved)
            assertEquals(PushState.Active(NTFY.packageName, listOf(NTFY)), registrar.state.value)
        }

    @Test
    fun aNewEndpointAfterNotificationsWereTurnedOffDoesNotShowPushOn() =
        runTest {
            session.value = signedIn
            val registrar = startRegistrar()

            permission.status = PermissionStatus.Blocked
            registrar.onNewEndpoint(SECOND)
            runCurrent()

            assertEquals(listOf(FIRST, SECOND), api.saved)
            assertEquals(PushState.BlockedByAndroid, registrar.state.value)
        }

    @Test
    fun waitsForAndroidsPermissionThenRegistersWhenAllowed() =
        runTest {
            permission.status = PermissionStatus.CanAsk
            session.value = signedIn
            val registrar = startRegistrar()
            assertEquals(PushState.PermissionNeeded, registrar.state.value)
            assertEquals(emptyList(), connector.registeredWith)

            permission.allowOnRequest = true
            registrar.turnOn()
            runCurrent()

            assertEquals(listOf(FIRST), api.saved)
            assertTrue(registrar.state.value is PushState.Active)
        }

    @Test
    fun checksThePermissionAgainOnComingBackToTheFront() =
        runTest {
            permission.status = PermissionStatus.Blocked
            session.value = signedIn
            val registrar = startRegistrar()
            assertEquals(PushState.BlockedByAndroid, registrar.state.value)

            foreground.value = false
            runCurrent()
            permission.status = PermissionStatus.Granted
            foreground.value = true
            runCurrent()

            assertEquals(listOf(FIRST), api.saved)
            assertTrue(registrar.state.value is PushState.Active)
        }

    @Test
    fun signingOutUnregistersLocallyAndTheNextSignInRegistersAgain() =
        runTest {
            session.value = signedIn
            val registrar = startRegistrar()

            registrar.clear()
            session.value = SessionState.SignedOut(testServer)
            runCurrent()

            assertEquals(1, connector.unregistered)
            assertEquals(PushState.NotAvailable, registrar.state.value)

            // The server dropped the row with the session, so the same endpoint is sent again.
            api.serverEndpoint = null
            session.value = signedIn
            runCurrent()

            assertEquals(listOf(FIRST, FIRST), api.saved)
        }

    @Test
    fun aSignOutDuringARegistrationsCallToTheServerDoesntWaitForIt() =
        runTest {
            val registrar = startRegistrar()
            api.whileAnswering = {
                registrar.clear()
                session.value = SessionState.SignedOut(testServer)
            }

            session.value = signedIn
            runCurrent()

            assertTrue(connector.unregistered > 0)
            assertEquals(PushState.NotAvailable, registrar.state.value)
        }

    @Test
    fun registersAgainWhenTheDistributorDropsTheRegistration() =
        runTest {
            session.value = signedIn
            val registrar = startRegistrar()

            connector.installed = listOf(NTFY.copy(packageName = "org.unifiedpush.distributor.nextpush"))
            registrar.onUnregistered()
            runCurrent()

            assertEquals(2, connector.registeredWith.size)
        }

    @Test
    fun registersAtTheDistributorTheMemberPicks() =
        runTest {
            connector.installed = listOf(NTFY, NEXTPUSH)
            session.value = signedIn
            val registrar = startRegistrar()

            connector.answer = SECOND
            registrar.chooseDistributor(NEXTPUSH.packageName)
            runCurrent()

            assertEquals(NEXTPUSH.packageName, connector.chosen)
            assertEquals(listOf(FIRST, SECOND), api.saved)
            assertEquals(PushState.Active(NEXTPUSH.packageName, listOf(NTFY, NEXTPUSH)), registrar.state.value)
        }

    @Test
    fun turnedOffItStaysOffAcrossStartsUntilTurnedOnAgain() =
        runTest {
            session.value = signedIn
            val registrar = startRegistrar()

            registrar.turnOff()
            runCurrent()

            assertEquals(PushState.TurnedOff, registrar.state.value)
            assertEquals(1, connector.unregistered)
            assertEquals(null, api.serverEndpoint)

            val restarted = startRegistrar()
            assertEquals(PushState.TurnedOff, restarted.state.value)
            assertEquals(1, connector.registeredWith.size)

            restarted.turnOn()
            runCurrent()

            assertTrue(restarted.state.value is PushState.Active)
            assertEquals(FIRST.endpoint, api.serverEndpoint)
            assertEquals(0, permission.requests)
        }

    @Test
    fun turnedOffOfflineTheServerForgetsThePhoneOnTheNextStart() =
        runTest {
            session.value = signedIn
            val registrar = startRegistrar()
            api.offline = true
            registrar.turnOff()
            runCurrent()
            assertEquals(FIRST.endpoint, api.serverEndpoint)

            api.offline = false
            startRegistrar()

            assertEquals(null, api.serverEndpoint)
        }
}
