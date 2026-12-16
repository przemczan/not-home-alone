package com.nothomealone.notifications.push

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.clickOnUiThread
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.runBlocking
import okio.Path.Companion.toOkioPath
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * The notification ask over Today (design 1.7, mobile-app 0020): shown once on this phone, while Android
 * would ask the member and push could work, and never again by itself once answered either way.
 */
@OptIn(ExperimentalTestApi::class)
class NotificationAskTest {
    private val directory = Files.createTempDirectory("notification-ask-test")
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val session =
        MutableStateFlow<SessionState>(
            SessionState.SignedIn(testServer, SignedInMember("m1", "Anna Nowak", isAdmin = false), Family("Nowakowie")),
        )
    private val connector = FakePushConnector()

    /** DataStore allows one store per file in a process: each phone gets its own. */
    private var phones = 0

    @AfterTest
    fun cleanUp() {
        scope.cancel()
        directory.toFile().deleteRecursively()
    }

    /** The ask on a phone whose [permission] is as given, after the registrar's first check this start. */
    private fun ask(
        permission: FakeNotificationPermission = FakeNotificationPermission().apply { status = PermissionStatus.CanAsk },
    ): NotificationAsk {
        val registrar = PushRegistrar(session, FakePushApi(), connector, permission, scope)
        connector.registrar = registrar
        runBlocking { registrar.register() }
        val preferences =
            DevicePreferences(
                PreferenceDataStoreFactory.createWithPath(scope = scope) {
                    directory.resolve("device_preferences_${phones++}.preferences_pb").toOkioPath()
                },
            )
        return NotificationAsk(registrar, permission, preferences)
    }

    private fun NotificationAsk.asks(): Boolean = runBlocking { shouldAsk.first() }

    @Test
    fun asksWhileAndroidWouldAskAndNotAfterNotNow() {
        val ask = ask()
        assertTrue(ask.asks())

        runBlocking { ask.notNow() }

        assertFalse(ask.asks())
    }

    @Test
    fun turningOnShowsAndroidsDialogAndDoesntAskAgainWhenRefused() {
        val permission = FakeNotificationPermission().apply { status = PermissionStatus.CanAsk }
        val ask = ask(permission)
        assertTrue(ask.asks())

        runBlocking { ask.turnOn() }

        assertEquals(1, permission.requests)
        // "Don't allow" leaves the permission askable, but the app doesn't ask by itself again.
        assertFalse(ask.asks())
    }

    @Test
    fun turningOnRegistersAtOnceWhenAllowed() {
        val permission =
            FakeNotificationPermission().apply {
                status = PermissionStatus.CanAsk
                allowOnRequest = true
            }
        val ask = ask(permission)

        runBlocking { ask.turnOn() }

        assertEquals(listOf(VAPID_KEY), connector.registeredWith)
        assertFalse(ask.asks())
    }

    @Test
    fun doesntAskWhereAndroidDoesntAskTheMember() {
        val ask = ask(FakeNotificationPermission(asksMember = false).apply { status = PermissionStatus.CanAsk })

        assertFalse(ask.asks())
    }

    @Test
    fun doesntAskUnlessThePermissionIsWhatStopsPush() {
        assertFalse(ask(FakeNotificationPermission().apply { status = PermissionStatus.Granted }).asks(), "Granted")
        assertFalse(ask(FakeNotificationPermission().apply { status = PermissionStatus.Blocked }).asks(), "Blocked")
        connector.installed = emptyList()
        assertFalse(ask(FakeNotificationPermission().apply { status = PermissionStatus.CanAsk }).asks(), "No distributor")
    }

    // The Compose tests never block their thread to read the ask: the sheet collects the ask on that thread,
    // and blocking it can stall both for good.
    @Test
    fun notNowClosesTheSheetForGood() {
        val ask = ask()
        val asking = ask.shouldAsk.stateIn(scope, SharingStarted.Eagerly, initialValue = true)
        runComposeUiTest {
            setContent { NhaTheme { NotificationAskSlot(onToday = true, ask = ask) } }
            waitFor(hasText("Get notified when…"))

            clickOnUiThread(hasText("Not now") and hasRole(Role.Button))

            waitUntil(timeoutMillis = 5_000) { onAllNodes(hasText("Get notified when…")).fetchSemanticsNodes().isEmpty() }
            waitUntil(timeoutMillis = 5_000) { !asking.value }
        }
    }

    @Test
    fun waitsForToday() {
        val ask = ask()
        runComposeUiTest {
            setContent { NhaTheme { NotificationAskSlot(onToday = false, ask = ask) } }
            waitForIdle()

            assertTrue(onAllNodes(hasText("Get notified when…")).fetchSemanticsNodes().isEmpty())
        }
        assertTrue(ask.asks())
    }
}
