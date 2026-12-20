package com.nothomealone.appupdate

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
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

    private val releaseNotes: SemanticsMatcher = hasContentDescription("Release notes") and hasClickAction()

    private fun version(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.RadioButton)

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
                            onChoose = { events += "choose $it" },
                            onOpenReleaseNotes = { events += "notes ${it.version}" },
                            onInstall = { events += "install" },
                            onOpenInstallSetting = { events += "open setting" },
                            onDismissPermission = { events += "not now" },
                        ),
                    snackbar = rememberSnackbarHostState(),
                    offline = offline,
                    timeZone = TimeZone.UTC,
                )
            }
        }
        waitForIdle()
    }

    @Test
    fun theVersionsAreListedWithThisAppsMarked() =
        runTest {
            show(AppUpdatesStates.list)

            onNode(hasText("App updates")).assertExists()
            onNode(hasText("Installed version") and hasText("0.3.0")).assertExists()
            onNode(hasText("VERSIONS ON GITHUB")).assertExists()
            onNode(version("0.4.1") and hasText("Released 1 April 2027")).assertIsSelected()
            onNode(version("0.4.0") and hasText("Released 18 March 2027")).assertIsNotSelected()
            onNode(version("0.3.0") and hasText("Installed")).assertExists()
            onNode(version("0.2.0") and hasText("Installed")).assertDoesNotExist()
            assertEquals(4, onAllNodes(releaseNotes).fetchSemanticsNodes().size)
        }

    @Test
    fun onlyNewerVersionsCanBeChosenAndGoingBackIsExplained() =
        runTest {
            show(AppUpdatesStates.list)

            onNode(version("0.4.1")).assertIsEnabled()
            onNode(version("0.4.0")).assertIsEnabled().performClick()
            onNode(version("0.3.0")).assertIsNotEnabled()
            onNode(version("0.2.0")).assertIsNotEnabled()
            onNode(hasText("Android can't install an older version", substring = true)).assertExists()

            assertEquals(listOf("choose 0.4.0"), events)
        }

    @Test
    fun withNoOlderVersionThereIsNoLineOnGoingBack() =
        runTest {
            show(AppUpdatesStates.list.copy(versions = LoadState.Content(AppUpdatesStates.versions.take(3), AppUpdatesStates.loadedAt)))

            onNode(hasText("Android can't install an older version", substring = true)).assertDoesNotExist()
        }

    @Test
    fun installNamesTheChosenVersion() =
        runTest {
            show(AppUpdatesStates.list.copy(chosen = AppVersion(0, 4, 0)))

            onNode(button("Install 0.4.0")).assertIsEnabled().performClick()
            onNode(button("Install 0.4.1")).assertDoesNotExist()

            assertEquals(listOf("install"), events)
        }

    @Test
    fun releaseNotesOpenTheirVersionsRelease() =
        runTest {
            show(AppUpdatesStates.list)

            onAllNodes(releaseNotes)[1].performClick()
            // A version that can't be chosen still has its notes.
            onAllNodes(releaseNotes)[3].performClick()

            assertEquals(listOf("notes 0.4.0", "notes 0.2.0"), events)
        }

    @Test
    fun theNewestAppHasNothingToInstall() =
        runTest {
            show(AppUpdatesStates.upToDate)

            onNode(hasText("You have the newest version.")).assertExists()
            onNode(hasText("Install", substring = true) and hasRole(Role.Button)).assertDoesNotExist()
        }

    @Test
    fun thePermissionIsExplainedWithItsSetting() =
        runTest {
            show(AppUpdatesStates.list.copy(step = InstallStep.AskingPermission))

            onNode(hasText("Let the app install its updates")).assertExists()
            onNode(hasText("Allow NotHomeAlone in the setting", substring = true)).assertExists()
            // The explanation takes Install's place while it shows.
            onNode(button("Install 0.4.1")).assertDoesNotExist()
            onNode(button("Open settings")).performClick()
            onNode(button("Not now")).performClick()

            assertEquals(listOf("open setting", "not now"), events)
        }

    @Test
    fun whileDownloadingInstallWaitsAndNoVersionCanBeChosen() =
        runTest {
            show(AppUpdatesStates.list.copy(step = InstallStep.Downloading(progress = 0.4f)))

            onNode(hasText("Downloading 0.4.1…")).assertExists()
            onNode(hasText("Install 0.4.1", substring = true) and hasRole(Role.Button)).assertIsNotEnabled()
            onNode(version("0.4.0")).assertIsNotEnabled()
        }

    @Test
    fun installingAsksToConfirmInAndroid() =
        runTest {
            show(AppUpdatesStates.list.copy(step = InstallStep.Installing))

            onNode(hasText("Confirm the install in Android's window.")).assertExists()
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
    fun whileLoadingTheInstalledVersionShowsAlready() =
        runTest {
            show(AppUpdatesUiState(installedVersion = "0.3.0"))

            onNode(hasText("Installed version") and hasText("0.3.0")).assertExists()
            onNode(hasRole(Role.RadioButton)).assertDoesNotExist()
            onNode(hasText("Install", substring = true) and hasRole(Role.Button)).assertDoesNotExist()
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

                onNode(hasText("Couldn't load the app versions")).assertExists()
                onNode(hasText(reason)).assertExists()
                onNode(button("Try again")).performClick()
                waitForIdle()
            }
        }

        assertEquals(listOf("refresh", "refresh"), events)
    }

    @Test
    fun offlineTheBannerShowsAndBackLeaves() =
        runTest {
            show(AppUpdatesStates.list, offline = true)

            onNode(hasText("Offline")).assertExists()
            onNode(hasContentDescription("Back") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("back"), events)
        }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
