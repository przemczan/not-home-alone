package com.nothomealone.applock

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.lifecycle.compose.LifecycleResumeEffect
import com.nothomealone.App
import com.nothomealone.SystemBack
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.BearerTokenStore
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.signedInSessionJson
import com.nothomealone.chat.share.ShareInbox
import com.nothomealone.chat.share.SharedContent
import com.nothomealone.clickOnUiThread
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.notifications.push.NotificationTap
import com.nothomealone.notifications.push.NotificationTaps
import com.nothomealone.platform.DeviceSettings
import com.nothomealone.startAppModules
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.runBlocking
import org.koin.core.Koin
import org.koin.core.context.stopKoin
import org.koin.dsl.module
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/** The whole app opened from closed with the app lock on, as in AppTest, and a [FakeUnlockPrompt] that stays open. */
@OptIn(ExperimentalTestApi::class)
class LockedAppTest {
    private lateinit var koin: Koin
    private val unlocking = CompletableDeferred<UnlockResult>()
    private val prompt = FakeUnlockPrompt().apply { waitFor = unlocking }
    private val back = SystemBack()
    private var hidden = 0

    private val today = hasText(", Anna", substring = true) and isHeading()
    private val lockScreen = hasText("Unlock to see your family")
    private val signOut = hasText("Sign out") and hasRole(Role.Button)

    @BeforeTest
    fun startTheAppsModules() {
        val json = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())
        val session = signedInSessionJson().replace("\"language\":\"pl\"", "\"language\":\"en\"")
        val overrides =
            module {
                single<UnlockPrompt> { prompt }
                single<HttpClientEngine> {
                    MockEngine { request ->
                        when (request.url.encodedPath) {
                            "/api/meta" -> respond("""{"apiVersions":[{"version":"v1"}],"release":"1.4.2"}""", HttpStatusCode.OK, json)
                            "/api/v1/session" -> respond(session, HttpStatusCode.OK, json)
                            "/api/v1/modules" -> respond(MODULES, HttpStatusCode.OK, json)
                            else -> respond("", HttpStatusCode.NoContent)
                        }
                    }
                }
            }
        koin = startAppModules(overrides)
        runBlocking {
            koin.get<DeviceSettings>().setServerHost("home.nowak.family")
            koin.get<BearerTokenStore>().save("token-1")
            koin.get<DeviceSettings>().setSignedInProfile(
                """{"member":{"id":"m1","displayName":"Anna Nowak","isAdmin":false},"family":{"name":"Nowakowie"}}""",
            )
            koin.get<DeviceSettings>().setAppLockAgain(LockAgain.AtOnce.name)
        }
    }

    @AfterTest
    fun stopTheAppsModules() {
        stopKoin()
    }

    private fun ComposeUiTest.openTheApp() {
        setContent { back.Provide { App(onHideApp = { hidden++ }) } }
        waitFor(lockScreen)
    }

    @Test
    fun aTappedNotificationWaitsForUnlocking() =
        runComposeUiTest {
            val taps = koin.get<NotificationTaps>()
            openTheApp()
            runOnUiThread { taps.deliver(NotificationTap(id = "n1", link = "/settings/audit-log")) }
            waitForIdle()
            assertNotNull(taps.pending.value)

            unlocking.complete(UnlockResult.Unlocked)

            waitFor(hasText("Notifications") and isHeading())
            assertNull(taps.pending.value)
        }

    @Test
    fun aShareWaitsForUnlocking() =
        runComposeUiTest {
            openTheApp()
            runOnUiThread { koin.get<ShareInbox>().deliver(SharedContent.of(emptyList(), "https://family.example/recipe")!!) }
            waitForIdle()
            onNode(lockScreen).assertExists()

            unlocking.complete(UnlockResult.Unlocked)

            waitFor(hasText("Send to a chat") and isHeading())
        }

    @Test
    fun signingOutFromTheLockScreenDropsWhatWaitedAndSwitchesTheLockOff() =
        runComposeUiTest {
            val taps = koin.get<NotificationTaps>()
            openTheApp()
            unlocking.complete(UnlockResult.Cancelled)
            runOnUiThread { taps.deliver(NotificationTap(id = "n1", link = "/settings/audit-log")) }
            waitFor(signOut)
            clickOnUiThread(signOut)
            waitFor(hasText("Sign out on this phone?"))
            clickOnUiThread(signOut)

            waitFor(hasText("Continue in your browser") and hasRole(Role.Button))
            waitUntil(timeoutMillis = 5_000) {
                !koin
                    .get<AppLock>()
                    .state.value.isOn
            }
            assertNull(taps.pending.value)
            assertNull(runBlocking { koin.get<DeviceSettings>().appLockAgain() })
        }

    @Test
    fun backOnTheLockScreenHidesTheAppAndLeavesTheScreensUnderIt() =
        runComposeUiTest {
            openTheApp()
            onNode(today).assertDoesNotExist()
            runOnUiThread { back.press() }
            waitForIdle()
            assertEquals(1, hidden)
            assertEquals(0, back.leaves)

            clickOnUiThread(signOut)
            waitFor(hasText("Sign out on this phone?"))
            runOnUiThread { back.press() }
            waitUntil(timeoutMillis = 5_000) { onAllNodes(hasText("Sign out on this phone?")).fetchSemanticsNodes().isEmpty() }
            assertEquals(1, hidden)
        }

    @Test
    fun theScreensUnderTheLockCountAsNotSeenUntilItOpens() =
        runComposeUiTest {
            var seen = false
            runBlocking { koin.get<AuthRepository>().restore() }
            val session = koin.get<AuthRepository>().session.value as SessionState.SignedIn
            setContent {
                NhaTheme {
                    AppLockHost(session = session, onHideApp = {}) {
                        LifecycleResumeEffect(Unit) {
                            seen = true
                            onPauseOrDispose { seen = false }
                        }
                    }
                }
            }
            waitFor(lockScreen)
            assertFalse(seen)

            unlocking.complete(UnlockResult.Unlocked)
            waitUntil(timeoutMillis = 5_000) { seen }
        }

    private companion object {
        val MODULES = """{"modules":[{"key":"${ModuleKeys.CHAT}","on":true,"requires":[],"permission":"edit"}]}"""
    }
}
