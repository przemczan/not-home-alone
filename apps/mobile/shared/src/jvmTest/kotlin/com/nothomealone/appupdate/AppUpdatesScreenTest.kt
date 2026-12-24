package com.nothomealone.appupdate

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.TimeZone
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals

/** App updates (docs/mobile-app/decisions/0026) on its content with fixed states, in UTC. */
@OptIn(ExperimentalTestApi::class)
class AppUpdatesScreenTest {
    private val events = mutableListOf<String>()

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    private fun row(version: String): SemanticsMatcher = hasText(version) and hasText("Released", substring = true) and hasRole(Role.Button)

    private fun runTest(block: ComposeUiTest.() -> Unit) = runDesktopComposeUiTest(width = WIDTH, height = HEIGHT, block = block)

    private fun ComposeUiTest.show(
        uiState: AppUpdatesUiState,
        offline: Boolean = false,
    ) {
        setContent {
            NhaTheme {
                AppUpdatesContent(
                    uiState = uiState,
                    actions =
                        AppUpdatesActions(
                            onBack = { events += "back" },
                            onRefresh = { events += "refresh" },
                            onInstallVersion = { events += "install $it" },
                            onStopDownload = { events += "stop" },
                            onOpenReleaseNotes = { events += "notes ${it.version}" },
                            onInstall = { events += "install" },
                            onOpenInstallSetting = { events += "open setting" },
                            onDismissPermission = { events += "not now" },
                            onIncludeBetas = { events += "betas $it" },
                        ),
                    offline = offline,
                    timeZone = TimeZone.UTC,
                )
            }
        }
        waitForIdle()
    }

    @Test
    fun theNewestIsOfferedOverEveryVersion() =
        runTest {
            show(AppUpdatesStates.list)

            onNode(hasText("Runs 0.3.0")).assertExists()
            onNode(hasText("0.4.1") and hasText("is out")).assertExists()
            onNode(row("0.4.0") and hasText("Released 18 Mar 2027")).assertExists()
            onNode(row("0.3.0") and hasText("Installed")).assertExists()
            onNode(row("0.2.0") and hasText("Installed")).assertDoesNotExist()
            onNode(button("Install 0.4.1")).performClick()

            assertEquals(listOf("install"), events)
        }

    @Test
    fun betasAreSwitchedForThisPhoneOnly() =
        runTest {
            val betas = hasText("Include beta versions") and hasText("For this phone only.", substring = true) and hasRole(Role.Switch)
            show(AppUpdatesStates.list)

            onNode(betas).assertIsOff().performClick()

            assertEquals(listOf("betas true"), events)
        }

    @Test
    fun betasCantBeSwitchedDuringAnInstallOrOnABuildItsStoreUpdates() {
        runTest {
            show(AppUpdatesStates.downloading)
            onNode(hasRole(Role.Switch)).assertIsNotEnabled()
        }
        runTest {
            show(AppUpdatesStates.list.copy(includeBetas = null))
            onNode(hasRole(Role.Switch)).assertDoesNotExist()
        }
    }

    @Test
    fun aVersionOpensWithItsNotesAndInstallsWhenItIsNewer() =
        runTest {
            show(AppUpdatesStates.list)

            onNode(row("0.4.0")).performClick()
            waitForIdle()
            onNode(button("Release notes")).performClick()
            onNode(button("Install 0.4.0")).performClick()
            waitForIdle()

            assertEquals(listOf("notes 0.4.0", "install 0.4.0"), events)
        }

    @Test
    fun anOlderVersionOpensWithItsNotesAndWhyItCantBeInstalled() =
        runTest {
            show(AppUpdatesStates.list)

            onNode(row("0.2.0")).performClick()
            waitForIdle()
            onNode(hasText("Android can't install an older version", substring = true)).assertExists()
            onNode(hasText("Install ", substring = true) and hasRole(Role.Button)).assertDoesNotExist()
            onNode(button("Release notes")).performClick()

            assertEquals(listOf("notes 0.2.0"), events)
        }

    @Test
    fun theNewestAppOnlyChecksAgain() =
        runTest {
            show(AppUpdatesStates.upToDate)

            onNode(hasText("0.4.1") and hasText("is the latest")).assertExists()
            onNode(hasText("Install ", substring = true) and hasRole(Role.Button)).assertDoesNotExist()
            onNode(button("Check now")).performClick()
            waitForIdle()

            assertEquals(listOf("refresh"), events)
        }

    @Test
    fun thePermissionIsExplainedWithItsSetting() =
        runTest {
            show(AppUpdatesStates.list.copy(step = InstallStep.AskingPermission))

            onNode(hasText("Let the app install its updates")).assertExists()
            onNode(hasText("Allow NotHomeAlone in the setting", substring = true)).assertExists()
            onNode(button("Install 0.4.1")).assertDoesNotExist()
            onNode(button("Open Android settings")).performClick()
            onNode(button("Not now")).performClick()

            assertEquals(listOf("open setting", "not now"), events)
        }

    @Test
    fun aDownloadSaysHowMuchIsDoneAndCanBeStopped() =
        runTest {
            show(AppUpdatesStates.downloading)

            onNode(hasText("Downloading 0.4.1")).assertExists()
            onNode(hasText("0.4.1") and hasText("31 of 48 MB")).assertExists()
            onNode(hasText("Install ", substring = true) and hasRole(Role.Button)).assertDoesNotExist()
            onNode(hasContentDescription("Close") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("stop"), events)
        }

    @Test
    fun installingAsksToConfirmInAndroid() =
        runTest {
            show(AppUpdatesStates.list.copy(step = InstallStep.Installing))

            onNode(hasText("Confirm in Android's window")).assertExists()
            onNode(hasContentDescription("Close")).assertDoesNotExist()
        }

    @Test
    fun aCancelledInstallSaysSoAndCanBeTriedAgain() =
        runTest {
            show(AppUpdatesStates.list.copy(step = InstallStep.Cancelled))

            onNode(hasText("The install was cancelled.")).assertExists()
            onNode(button("Install 0.4.1")).assertIsEnabled()
        }

    @Test
    fun aFailedInstallSaysWhy() {
        val reasons =
            mapOf(
                InstallFailure.Unreachable to "The download stopped: GitHub can't be reached. Try again.",
                InstallFailure.NotVerified(ReleaseVerificationFailure.MissingFile) to
                    "The release is missing one of its files, so nothing was installed.",
                InstallFailure.NotVerified(ReleaseVerificationFailure.BadSignature) to
                    "The release's signature doesn't check out, so nothing was installed.",
                InstallFailure.NotVerified(ReleaseVerificationFailure.NotListed) to
                    "The release's checksums don't list the app, so nothing was installed.",
                InstallFailure.NotVerified(ReleaseVerificationFailure.HashMismatch) to
                    "The download doesn't match the release's checksum, so nothing was installed. Try again.",
                InstallFailure.Refused("INSTALL_FAILED_UPDATE_INCOMPATIBLE") to
                    "Android refused the update: INSTALL_FAILED_UPDATE_INCOMPATIBLE",
                InstallFailure.Refused(null) to "Android refused the update.",
            )
        reasons.forEach { (failure, text) ->
            runTest {
                show(AppUpdatesStates.list.copy(step = InstallStep.Failed(failure)))

                onNode(hasText("0.4.1 wasn't installed") and hasText(text)).assertExists()
                onNode(button("Install 0.4.1")).assertIsEnabled()
            }
        }
    }

    @Test
    fun withNoReleaseYetItSaysSo() =
        runTest {
            show(AppUpdatesUiState(installedVersion = "0.3.0", versions = LoadState.Content(emptyList(), AppUpdatesStates.loadedAt)))

            onNode(hasText("No app versions yet")).assertExists()
            onNode(hasText("GitHub has no release of the app yet.")).assertExists()
            onNode(button("Try again")).performClick()
            waitForIdle()

            assertEquals(listOf("refresh"), events)
        }

    @Test
    fun aFailedLoadSaysWhetherGitHubRefusedOrCouldntBeReached() {
        mapOf(
            GitHubRefusedException(403) to "GitHub didn't send the list just now. Try again in a few minutes.",
            IOException("offline") to "GitHub can't be reached. Check your connection and try again.",
        ).forEach { (cause, reason) ->
            runTest {
                show(AppUpdatesUiState(installedVersion = "0.3.0", versions = LoadState.Error(cause)))

                onNode(hasText("The app versions didn't load")).assertExists()
                onNode(hasText(reason)).assertExists()
                onNode(button("Try again")).performClick()
                waitForIdle()
            }
        }

        assertEquals(listOf("refresh", "refresh"), events)
    }

    @Test
    fun offlineTheButtonSaysWhyItWaits() =
        runTest {
            show(AppUpdatesStates.list, offline = true)

            onNode(hasText("Offline", substring = true) and hasRole(Role.Button).not()).assertExists()
            onNode(button("Install when you're online")).assertIsNotEnabled()
            onNode(hasContentDescription("Back") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("back"), events)
        }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
