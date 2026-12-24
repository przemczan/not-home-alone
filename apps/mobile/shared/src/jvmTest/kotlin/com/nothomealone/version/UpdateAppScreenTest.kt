package com.nothomealone.version

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.appupdate.AppUpdateCache
import com.nothomealone.appupdate.AppUpdateDownloader
import com.nothomealone.appupdate.AppUpdatesViewModel
import com.nothomealone.appupdate.FakeAppInstaller
import com.nothomealone.appupdate.GitHubAppReleases
import com.nothomealone.appupdate.TestGitHub
import com.nothomealone.appupdate.TestSigner
import com.nothomealone.auth.testServer
import com.nothomealone.data.api.testAppInfo
import com.nothomealone.live.FakeNetworkMonitor
import com.nothomealone.notifications.push.devicePreferencesInMemory
import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.NetworkMonitor
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.io.files.Path
import org.koin.core.context.startKoin
import org.koin.core.context.stopKoin
import org.koin.core.module.dsl.viewModel
import org.koin.dsl.module
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Clock

@OptIn(ExperimentalTestApi::class)
class UpdateAppScreenTest {
    @Test
    fun saysWhyAndComparesTheVersions() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    UpdateAppContent(
                        server = testServer,
                        appVersions = Versions("1.0.0", "v1"),
                        serverVersions = Versions("2.0.0", "v2"),
                        updateSource = AppUpdateSource.PlayStore,
                        onUpdate = {},
                        onChangeServer = {},
                        onLeaveApp = {},
                    )
                }
            }

            onNode(hasText("Update the app") and isHeading()).assertIsDisplayed()
            onNode(hasText("Your family's server is newer than this app. Everything you have stays where it is.")).assertIsDisplayed()
            onNode(hasText("This app") and hasText("1.0.0") and hasText("API v1")).assertIsDisplayed()
            onNode(hasText("Server") and hasText("2.0.0") and hasText("home.nowak.family · API v2")).assertIsDisplayed()
        }

    @Test
    fun theButtonFollowsTheBuildAndBackLeavesTheApp() =
        runComposeUiTest {
            var source by mutableStateOf(AppUpdateSource.PlayStore)
            var updates = 0
            var leaves = 0
            var changes = 0
            val back = SystemBack()
            setContent {
                back.Provide {
                    NhaTheme {
                        UpdateAppContent(
                            server = testServer,
                            appVersions = Versions("1.0.0", "v1"),
                            serverVersions = null,
                            updateSource = source,
                            onUpdate = { updates++ },
                            onChangeServer = { changes++ },
                            onLeaveApp = { leaves++ },
                        )
                    }
                }
            }
            val labels =
                mapOf(
                    AppUpdateSource.PlayStore to "Open the Play Store",
                    AppUpdateSource.FDroid to "Open F-Droid",
                    AppUpdateSource.Download to "Download the update",
                    AppUpdateSource.Xcode to "See how to update",
                )

            labels.forEach { (shown, label) ->
                source = shown
                waitForIdle()
                onNode(hasText(label) and hasRole(Role.Button)).performClick()
            }
            assertEquals(AppUpdateSource.entries.toSet(), labels.keys)
            assertEquals(4, updates)
            onNode(hasText("Change the server") and hasRole(Role.Button)).performClick()
            assertEquals(1, changes)
            // No check answered yet: only the app's own versions.
            onNode(hasText("Server")).assertDoesNotExist()

            runOnUiThread { back.press() }
            waitForIdle()
            assertEquals(1, leaves)
        }

    private val external = mutableListOf<String>()

    private val browser =
        object : BrowserLauncher {
            override fun openInTab(url: String) = true

            override fun openExternally(url: String): Boolean {
                external += url
                return true
            }
        }

    private fun ComposeUiTest.showUpdateApp(
        appInfo: AppInfo,
        back: SystemBack = SystemBack(),
        onLeaveApp: () -> Unit = {},
    ) {
        setContent {
            back.Provide {
                NhaTheme {
                    UpdateAppScreen(
                        prompt = VersionPrompt.UpdateApp(testServer, serverMeta = null),
                        onChangeServer = {},
                        onLeaveApp = onLeaveApp,
                        appInfo = appInfo,
                        browserLauncher = browser,
                    )
                }
            }
        }
        waitForIdle()
    }

    @Test
    fun theStoreBuildsOpenTheirStore() {
        val play = testAppInfo.copy(buildFlavor = "play")
        val fdroid = testAppInfo.copy(installerPackage = "org.fdroid.fdroid")
        runComposeUiTest {
            showUpdateApp(play)
            onNode(hasText("Open the Play Store") and hasRole(Role.Button)).performClick()
        }
        runComposeUiTest {
            showUpdateApp(fdroid)
            onNode(hasText("Open F-Droid") and hasRole(Role.Button)).performClick()
        }

        assertEquals(listOf(play.updatePage(), fdroid.updatePage()), external)
    }

    @Test
    fun theDirectApkBuildOpensAppUpdatesOverTheScreenAndBackReturns() {
        val directory = Files.createTempDirectory("update-app-screen-test").toFile()
        val gitHub = TestGitHub().apply { publish("0.2.0", ByteArray(16), TestSigner()) }
        val cache = AppUpdateCache(Path(directory.resolve("app-updates").path))
        startKoin {
            modules(
                module {
                    single<NetworkMonitor> { FakeNetworkMonitor() }
                    single { OfflineState(get()) }
                    viewModel {
                        AppUpdatesViewModel(
                            releases = GitHubAppReleases(gitHub.client, testAppInfo.releaseRepository),
                            downloader = AppUpdateDownloader(gitHub.client, emptyList(), cache),
                            installer = FakeAppInstaller(),
                            cache = cache,
                            browserLauncher = browser,
                            networkMonitor = get(),
                            clock = Clock.System,
                            devicePreferences = devicePreferencesInMemory(),
                            appInfo = testAppInfo,
                        )
                    }
                },
            )
        }
        try {
            runComposeUiTest {
                val back = SystemBack()
                var leaves = 0
                showUpdateApp(testAppInfo, back) { leaves++ }

                onNode(hasText("Download the update") and hasRole(Role.Button)).performClick()
                waitFor(hasText("Install 0.2.0") and hasRole(Role.Button))
                onNode(hasText("App updates")).assertIsDisplayed()

                // System back returns to the update prompt rather than leaving the app.
                runOnUiThread { back.press() }
                waitForIdle()
                onNode(hasText("Update the app") and isHeading()).assertIsDisplayed()
                assertEquals(0, leaves)

                // So does the header's back.
                onNode(hasText("Download the update") and hasRole(Role.Button)).performClick()
                waitFor(hasText("Install 0.2.0") and hasRole(Role.Button))
                onNode(hasContentDescription("Back") and hasRole(Role.Button)).performClick()
                waitForIdle()
                onNode(hasText("Update the app") and isHeading()).assertIsDisplayed()

                runOnUiThread { back.press() }
                waitForIdle()
                assertEquals(1, leaves)
            }
            assertEquals(emptyList(), external)
        } finally {
            stopKoin()
            directory.deleteRecursively()
        }
    }
}
