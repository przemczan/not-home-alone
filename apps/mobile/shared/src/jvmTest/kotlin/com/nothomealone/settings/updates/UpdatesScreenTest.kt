package com.nothomealone.settings.updates

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.auth.MetaCheck
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.api.testApiClient
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.settings.RecordingClipboard
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.version.VersionGate
import com.nothomealone.waitFor
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.flow.MutableStateFlow
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

/** Server updates: its content with fixed states, and the screen on its ViewModel, on 18 December 2026 in Warsaw. */
@OptIn(ExperimentalTestApi::class)
class UpdatesScreenTest {
    private val events = mutableListOf<String>()
    private val clipboard = RecordingClipboard()

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.shows(vararg texts: String) = texts.forEach { onNode(hasText(it)).assertExists() }

    private fun ComposeUiTest.showsNo(vararg texts: String) = texts.forEach { onNode(hasText(it)).assertDoesNotExist() }

    private fun ComposeUiTest.open(text: String) {
        clickOnUiThread(button(text))
        waitForIdle()
    }

    private fun runTest(block: ComposeUiTest.() -> Unit) = runDesktopComposeUiTest(width = WIDTH, height = HEIGHT, block = block)

    private fun ComposeUiTest.show(uiState: UpdatesUiState) {
        setContent {
            CompositionLocalProvider(LocalClipboard provides clipboard) {
                NhaTheme {
                    UpdatesContent(
                        uiState = uiState,
                        actions =
                            UpdatesActions(
                                onBack = { events += "back" },
                                onRefresh = { events += "refresh" },
                                onCheckNow = { events += "check now" },
                                onOpenLink = { events += "open $it" },
                                onInstall = { events += "install" },
                                onSwitchBranch = { events += "switch $it" },
                                onIncludeBetas = { events += "betas $it" },
                                onFollowAgain = { events += "follow again" },
                                onDone = { events += "done" },
                            ),
                        clock = UpdatesStates.clock,
                    )
                }
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.showRun(run: UpdateRun) = show(UpdatesStates.loaded(card = UpdateCard.Result(run)))

    @Test
    fun aNewerReleaseIsInstalledFromTheDock() =
        runTest {
            show(UpdatesStates.loaded())

            shows("Runs 1.6.0", "What's new", "Shopping mode keeps the screen on.\nBackups copy to a second disk.")
            onNode(hasText("1.7.0") and hasText("is out")).assertExists()
            open("Install 1.7.0")
            clickOnUiThread(hasContentDescription("Check now"))

            assertEquals(listOf("install", "check now"), events)
        }

    @Test
    fun theOptionsHoldTheNotesTheLastUpdateAndTheBetas() =
        runTest {
            show(UpdatesStates.loaded())

            clickOnUiThread(hasContentDescription("More options"))
            waitForIdle()
            onNode(hasText("Last update") and hasText("1.5.2 to 1.6.0 · 2 November at 21:14")).assertExists()
            clickOnUiThread(hasText("Include beta versions") and hasRole(Role.Switch))
            open("Release notes")
            open("Release notes on GitHub")

            assertEquals(listOf("betas true", "open ${UpdatesStates.latest.url}"), events)
        }

    @Test
    fun theOptionsCloseAsAnUpdateStartsAndComeBackFromTheNotes() =
        runTest {
            show(UpdatesStates.loaded())
            val options = hasText("Include beta versions") and hasRole(Role.Switch)

            clickOnUiThread(hasContentDescription("More options"))
            waitFor(options)
            open("Release notes")
            clickOnUiThread(hasContentDescription("Close"))
            waitFor(options)
            open("Install 1.7.0")

            waitUntil { onAllNodes(options).fetchSemanticsNodes().isEmpty() }
            assertEquals(listOf("install"), events)
        }

    @Test
    fun theLatestReleaseOffersToCheck() =
        runTest {
            show(UpdatesStates.loaded(UpdatesStates.upToDate))

            onNode(hasText("1.7.0") and hasText("is the latest")).assertExists()
            shows("Checked today at 09:12", "Include beta versions")
            open("Check now")

            assertEquals(listOf("check now"), events)
        }

    @Test
    fun aFailedCheckSaysWhyAndWhen() =
        runTest {
            val failed = UpdatesStates.newer.check.copy(lastFailedAt = UpdatesStates.loadedAt, failure = ReleaseCheckFailure.Network)
            show(
                UpdatesStates.loaded(
                    UpdatesStates.newer.copy(check = failed),
                    checkError = CheckNowError.RateLimited(Instant.parse("2026-12-18T09:02:00Z")),
                ),
            )

            shows(
                "GitHub couldn't be reached.\nToday at 10:00",
                "The server checks at most once a minute and 10 times an hour. Try again after 10:02.",
            )
        }

    @Test
    fun aRefusedInstallSaysWhy() =
        runTest {
            show(UpdatesStates.loaded(installError = InstallError.InProgress))

            shows("The update didn't start", "An update is already running.")
        }

    @Test
    fun aContainerGetsTheComposeCommandInsteadOfInstalling() =
        runTest {
            show(UpdatesStates.loaded(UpdatesStates.container.copy(sameTrack = false)))

            shows("1.7.0 is a new major version")
            showsNo("Install 1.7.0")
            open("Show the command")
            open("Copy the command")

            assertEquals(listOf("docker compose pull && docker compose up -d"), clipboard.copied)
        }

    @Test
    fun switchedOffGetsTheSwitchOnCommandAndTheOneLiner() =
        runTest {
            show(UpdatesStates.loaded(UpdatesStates.switchedOff))

            showsNo("Install 1.7.0")
            open("Switch on updates")
            shows("sudo nothomealone update-from-ui on")
            clickOnUiThread(hasContentDescription("Close"))
            waitUntil { onAllNodes(hasText("sudo nothomealone update-from-ui on")).fetchSemanticsNodes().isEmpty() }
            open("Update on the server")
            shows("curl -fsSL https://github.com/nothomealone/nothomealone/releases/latest/download/install.sh | sudo bash")
        }

    @Test
    fun anInterruptedUpdateGetsTheRecoveryCommand() =
        runTest {
            show(UpdatesStates.loaded(UpdatesStates.interrupted))

            shows("The last update was interrupted")
            open("Copy the command")

            assertEquals(listOf("sudo nothomealone update-recover"), clipboard.copied)
        }

    @Test
    fun checksOffLeavesNothingToDo() =
        runTest {
            show(UpdatesStates.loaded(UpdatesStates.checksOff))

            shows(
                "Updates can't be installed from Settings while release checks are off.",
                "Release checks are off: UPDATE_CHECK=false in the server's settings turns them off.",
            )
            onNode(button("Release checks are off")).assertIsNotEnabled()
            showsNo("Include beta versions")
        }

    @Test
    fun aBetaNewerThanTheLatestReleaseSaysWhyItIsNotTakenBack() =
        runTest {
            show(UpdatesStates.loaded(UpdatesStates.olderLatest))

            onNode(hasText("Settings never goes back to an older release", substring = true)).assertExists()
            showsNo("Install 1.7.0", "is the latest")
        }

    @Test
    fun aDevelopmentBuildShowsItsBranchAndCommitAndIsNeverUpToDate() =
        runTest {
            val commit = "0123456789abcdef0123456789abcdef01234567"
            val running = UpdatesStates.upToDate.running.copy(commit = commit, branch = "feature/lists")
            show(UpdatesStates.loaded(UpdatesStates.upToDate.copy(running = running)))

            shows("feature/lists", "This is a development build from a branch. Releases aren't offered to it.")
            showsNo("is the latest")
            open("0123456")

            assertEquals(listOf("open https://github.com/nothomealone/nothomealone/commit/$commit"), events)
        }

    @Test
    fun gitModeOffersTheBranchsNewCommitAndSwitchesToAPickedBranch() =
        runTest {
            show(
                UpdatesStates.loaded(
                    UpdatesStates.gitBranches,
                    switchError = SwitchBranchError("widgets", SwitchBranchReason.MigrationsMissing),
                ),
            )

            shows(
                "widgets doesn't have every migration this database has run, so its build couldn't open the database.",
                "the ffmpeg recipe differs from the running release's",
            )
            open("Update")
            open("Latest commit")
            shows("shopping-mode · 1111111")
            open("Branch")
            shows("calendar-sync", "main", "Done")
            open("widgets")

            assertEquals(
                listOf("install", "open https://github.com/anna/nothomealone/commit/0123abc${"0".repeat(33)}", "switch widgets"),
                events,
            )
        }

    @Test
    fun backOnMainSaysWhy() =
        runTest {
            show(UpdatesStates.loaded(UpdatesStates.gitReturnedToMain))

            shows("shopping-mode was deleted on the remote (likely merged), so this instance is back on main. Press Update to build main.")
        }

    @Test
    fun aRunShowsItsStepAndWaitsForTheServerWhileItIsAway() =
        runTest {
            var card by mutableStateOf(UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.BackingUp), serverAway = false))
            setContent {
                NhaTheme {
                    UpdatesContent(
                        UpdatesStates.loaded(card = card, offline = true),
                        UpdatesActions(),
                        UpdatesStates.clock,
                    )
                }
            }

            shows("Backing up the server", "The app comes back by itself")
            onNode(hasText("Back up the server") and hasStateDescription("Running")).assertExists()
            card = UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.Installing), serverAway = true)
            waitFor(hasText("The server is restarting. This screen waits for it to come back."))
            card = UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.RollingBack), serverAway = true)
            waitFor(hasText("The new version didn't work, so the version before is being put back."))
        }

    @Test
    fun aRolledBackRunSaysWhyAndIsTriedAgain() =
        runTest {
            showRun(UpdatesStates.rolledBack)

            shows("Version 1.7.0 didn't work, so the server put 1.6.0 back. Nothing was lost.", "The new version didn't start.")
            open("Try again")

            assertEquals(listOf("install"), events)
        }

    @Test
    fun aFailedRunNamesTheReleaseThatDidNotInstall() =
        runTest {
            showRun(UpdatesStates.ended(UpdateRunState.Failed, UpdateRunReason.MigrationsMissing))

            shows(
                "Version 1.7.0 wasn't installed. Nothing changed.",
                "1.7.0 doesn't know some of this database's changes (likely from a beta), so it wasn't installed. " +
                    "Nothing changed; the server keeps running.",
            )
        }

    @Test
    fun aFailedRollbackGivesTheRecoveryCommand() =
        runTest {
            showRun(UpdatesStates.ended(UpdateRunState.RolledBack, UpdateRunReason.RollbackFailed))

            shows("Putting the version before back failed. Run update-recover on the server.", "sudo nothomealone update-recover")
            open("Done")

            assertEquals(listOf("done"), events)
        }

    @Test
    fun aLostServerOffersTryAgain() =
        runTest {
            show(UpdatesStates.loaded(card = UpdateCard.Lost))

            shows("The server hasn't answered for 10 minutes. Check it on the server, then try again.")
            open("Try again")

            assertEquals(listOf("follow again"), events)
        }

    @Test
    fun aLoadErrorOffersTryAgain() =
        runTest {
            show(UpdatesUiState(overview = LoadState.Error(IOException("offline"))))

            shows("The updates can't be loaded")
            open("Try again")

            assertEquals(listOf("refresh"), events)
        }

    @Test
    fun installingFollowsTheRunToItsResultAndDoneLeavesTheScreen() =
        runTest {
            val repository =
                FakeUpdatesRepository().apply {
                    installAnswer = UpdatesStates.succeeded
                }
            val session = MutableStateFlow<SessionState>(SessionState.SignedOut(checkNotNull(ServerAddress.fromSaved("home.example"))))
            val versionGate = VersionGate(MetaCheck(testApiClient { respond("", HttpStatusCode.NotFound) }))
            val viewModel = UpdatesViewModel(repository, QueryCache(), versionGate, session, OfflineState(JvmNetworkMonitor()))
            setContent { NhaTheme { UpdatesScreen(navigator = Navigation(), viewModel = viewModel, browserLauncher = NoBrowser) } }
            waitFor(button("Install 1.7.0"))

            clickOnUiThread(button("Install 1.7.0"))
            waitFor(hasText("It took 5 minutes. The backup from before is kept on the server."))
            clickOnUiThread(button("Done"))

            assertEquals(listOf("back"), events)
        }

    private inner class Navigation : ShellNavigator {
        override fun push(route: Any) = Unit

        override fun back() {
            events += "back"
        }

        override fun openModule(moduleKey: String) = Unit

        override fun openNotifications() = Unit

        override fun openLink(path: String) = Unit
    }

    private object NoBrowser : BrowserLauncher {
        override fun openInTab(url: String) = true

        override fun openExternally(url: String) = true
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 1400
    }
}
