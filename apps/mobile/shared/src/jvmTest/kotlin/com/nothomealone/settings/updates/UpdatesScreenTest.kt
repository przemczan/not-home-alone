package com.nothomealone.settings.updates

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.Clipboard
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.NativeClipboard
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.auth.Family
import com.nothomealone.auth.MetaCheck
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.api.testApiClient
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.version.VersionGate
import com.nothomealone.waitFor
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.flow.MutableStateFlow
import java.awt.datatransfer.DataFlavor
import java.awt.datatransfer.StringSelection
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.Instant

/** Settings › Updates (15.2–15.7): its content with fixed states, and the screen on its ViewModel, in Warsaw. */
@OptIn(ExperimentalTestApi::class)
class UpdatesScreenTest {
    private val events = mutableListOf<String>()
    private val clipboard = RecordingClipboard()

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    private fun runTest(block: ComposeUiTest.() -> Unit) = runDesktopComposeUiTest(width = WIDTH, height = HEIGHT, block = block)

    private fun ComposeUiTest.show(uiState: UpdatesUiState) {
        setContent {
            CompositionLocalProvider(LocalClipboard provides clipboard) {
                NhaTheme {
                    UpdatesContent(
                        uiState = uiState,
                        actions =
                            UpdatesActions(
                                onRefresh = { events += "refresh" },
                                onCheckNow = { events += "check now" },
                                onOpenReleaseNotes = { events += "open $it" },
                                onOpenCommit = { events += "open-commit $it" },
                                onInstall = { events += "install" },
                                onSwitchBranch = { events += "switch $it" },
                                onFollowAgain = { events += "follow again" },
                                onDone = { events += "done" },
                            ),
                        timeZone = UpdatesStates.timeZone,
                    )
                }
            }
        }
        waitForIdle()
    }

    /** The screen on a ViewModel over [repository], as the app shows it. */
    private fun ComposeUiTest.showScreen(repository: FakeUpdatesRepository) {
        val session =
            MutableStateFlow<SessionState>(
                SessionState.SignedIn(
                    checkNotNull(ServerAddress.fromSaved("home.example")),
                    SignedInMember("m1", "Anna Nowak", true),
                    Family("Nowak"),
                ),
            )
        val versionGate = VersionGate(MetaCheck(testApiClient { respond("", HttpStatusCode.NotFound) }))
        val viewModel = UpdatesViewModel(repository, QueryCache(), versionGate, session)
        setContent {
            NhaTheme { UpdatesScreen(navigator = NoNavigation, viewModel = viewModel, browserLauncher = NoBrowser) }
        }
        waitFor(hasTestTag("updates-update"))
    }

    private fun ComposeUiTest.shows(text: String) {
        assertTrue(onAllNodes(hasText(text), useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty(), "No \"$text\"")
    }

    private fun ComposeUiTest.showsNo(text: String) {
        onNode(hasText(text), useUnmergedTree = true).assertDoesNotExist()
    }

    @Test
    fun theReleaseCardShowsTheWebsList() =
        runTest {
            show(UpdatesStates.loaded())

            shows("1.6.0")
            shows("1.7.0")
            shows("Release notes on GitHub")
            shows("18 December 2026, 09:12")
            shows("1.5.2 → 1.6.0, 2 November 2026, 21:14")
            shows("Succeeded")
            showsNo("Shopping mode keeps the screen on.\nBackups copy to a second disk.")

            onNode(hasTestTag("release-notes")).performClick()
            shows("Shopping mode keeps the screen on.\nBackups copy to a second disk.")
            onNode(hasTestTag("release-notes-link")).performClick()
            onNode(button("Check now")).performClick()

            assertEquals(listOf("open ${UpdatesStates.latest.url}", "check now"), events)
        }

    @Test
    fun aFailedCheckSaysWhy() =
        runTest {
            val failedAt = UpdatesStates.loadedAt
            show(
                UpdatesStates.loaded(
                    UpdatesStates.newer.copy(
                        check = UpdatesStates.newer.check.copy(lastFailedAt = failedAt, failure = ReleaseCheckFailure.Network),
                    ),
                ),
            )

            shows("Last check failed")
            shows("18 December 2026, 10:00")
            shows("GitHub couldn't be reached.")
        }

    @Test
    fun checkNowWhenRateLimitedSaysWhenToTryAgain() =
        runTest {
            show(UpdatesStates.loaded(checkError = CheckNowError.RateLimited(Instant.parse("2026-12-18T09:02:00Z"))))

            shows("The server checks at most once a minute and 10 times an hour. Try again after 10:02.")
        }

    @Test
    fun checkNowWhenRateLimitedWithoutATimeSaysLater() =
        runTest {
            show(UpdatesStates.loaded(checkError = CheckNowError.RateLimited(null)))

            shows("The server checks at most once a minute and 10 times an hour. Try again later.")
        }

    @Test
    fun whileCheckingTheButtonSaysSo() =
        runTest {
            show(UpdatesStates.loaded(checking = true))

            onNode(hasTestTag("check-now")).assertIsNotEnabled()
            shows("Checking…")
        }

    @Test
    fun aNewerReleaseOffersInstallUpdate() =
        runTest {
            show(UpdatesStates.loaded())

            shows("Version 1.7.0 is out. Installing it backs up the server first, and puts this version back if the new one doesn't start.")
            onNode(button("Install update")).performClick()

            assertEquals(listOf("install"), events)
        }

    @Test
    fun gitModeOffersTheBranchsNewCommit() =
        runTest {
            show(UpdatesStates.loaded(UpdatesStates.gitNewCommit))

            shows("Updates from shopping-mode of git@github.com:anna/nothomealone.git")
            shows(
                "A new commit is available: 1.7.0-dev+0123abc. Updating builds it on the server and backs the server up first, " +
                    "then puts this version back if the new one doesn't start.",
            )
            shows("The last build warned: the ffmpeg recipe differs from the running release's")
            onNode(hasTestTag("latest-commit-link")).performClick()
            onNode(button("Update")).performClick()

            assertEquals(listOf("open-commit https://github.com/anna/nothomealone/commit/0123abc${"0".repeat(33)}", "install"), events)
        }

    @Test
    fun gitModeSwitchesToAPickedBranchOrToMainAndSaysWhyASwitchWasRefused() =
        runTest {
            show(
                UpdatesStates.loaded(
                    UpdatesStates.gitBranches,
                    switchError = SwitchBranchError("widgets", SwitchBranchReason.MigrationsMissing),
                ),
            )

            shows("widgets doesn't have every migration this database has run, so its build couldn't open the database.")
            onNode(hasTestTag("git-switch")).assertIsNotEnabled()
            onNode(hasTestTag("git-branch-picker")).performClick()
            waitForIdle()
            // The branch it is on isn't offered.
            assertEquals(listOf("calendar-sync", "main", "widgets"), options())
            onNode(option("widgets"), useUnmergedTree = true).performClick()
            waitForIdle()
            onNode(button("Switch")).performClick()
            onNode(button("Switch to main")).performClick()

            assertEquals(listOf("switch widgets", "switch main"), events)
        }

    @Test
    fun backOnMainSaysWhyAndOffersNoSwitchToMain() =
        runTest {
            show(UpdatesStates.loaded(UpdatesStates.gitReturnedToMain))

            shows("Updates from main of git@github.com:anna/nothomealone.git")
            shows("shopping-mode was deleted on the remote (likely merged), so this instance is back on main. Press Update to build main.")
            onNode(hasTestTag("git-branch-picker")).assertExists()
            onNode(button("Switch to main")).assertDoesNotExist()
        }

    private fun option(branch: String): SemanticsMatcher = hasText(branch) and hasAnyAncestor(hasTestTag("git-branch-option"))

    /** The branches the open picker offers. */
    private fun ComposeUiTest.options(): List<String> =
        listOf("calendar-sync", "main", "shopping-mode", "widgets").filter { branch ->
            onAllNodes(option(branch), useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
        }

    @Test
    fun aRefusedInstallShowsTheWebsAlert() =
        runTest {
            show(UpdatesStates.loaded(installError = InstallError.NotLatest))

            shows("A newer release has been found since. Check the release above and install again.")
        }

    @Test
    fun aContainerGetsTheComposeCommands() =
        runTest {
            show(UpdatesStates.loaded(UpdatesStates.container.copy(sameTrack = false)))

            shows("Update by pulling the image")
            shows("docker compose pull")
            shows("docker compose up -d")
            shows(
                "Version 1.7.0 starts a new major version, which docker compose pull doesn't follow. Read the release notes, " +
                    "then change the image tag in the Compose file before pulling.",
            )
            onNode(button("Install update")).assertDoesNotExist()
        }

    @Test
    fun anInterruptedUpdateGetsTheRecoveryCommandAndCopyCopiesIt() =
        runTest {
            show(UpdatesStates.loaded(UpdatesStates.interrupted))

            shows("The last update was interrupted")
            shows("sudo nothomealone update-recover")
            shows("Interrupted")
            onNode(button("Install update")).assertDoesNotExist()

            onNode(hasTestTag("command-copy") and hasAnyAncestor(hasTestTag("updates-update"))).performClick()
            waitForIdle()

            assertEquals(listOf("sudo nothomealone update-recover"), clipboard.copied)
        }

    @Test
    fun switchedOffGetsTheSwitchOnCommandAndTheOneLiner() =
        runTest {
            show(UpdatesStates.loaded(UpdatesStates.switchedOff))

            shows(
                "Updating from Settings is switched off on the server. Switch it on with the first command, " +
                    "or update on the server with the install script's one-liner.",
            )
            shows("sudo nothomealone update-from-ui on")
            shows("curl -fsSL https://github.com/nothomealone/nothomealone/releases/latest/download/install.sh | sudo bash")
        }

    @Test
    fun checksOffSaysSoInBothCards() =
        runTest {
            show(UpdatesStates.loaded(UpdatesStates.checksOff))

            shows("Updates can't be installed from Settings while release checks are off.")
            shows("Release checks are off: UPDATE_CHECK=false in the server's settings turns them off.")
            onNode(button("Check now")).assertDoesNotExist()
        }

    @Test
    fun anUnsupportedInstallSaysSo() =
        runTest {
            show(UpdatesStates.loaded(UpdatesStates.unsupported))

            shows("This install can't update from Settings. Update it on the server.")
        }

    @Test
    fun theLatestReleaseSaysSo() =
        runTest {
            show(UpdatesStates.loaded(UpdatesStates.upToDate))

            shows("You're on the latest release.")
            onNode(button("Install update")).assertDoesNotExist()
        }

    @Test
    fun aBetaNewerThanTheLatestReleaseSaysWhyItIsNotTakenBack() =
        runTest {
            show(UpdatesStates.loaded(UpdatesStates.olderLatest))

            onNode(
                hasText(
                    "This server runs the beta 1.8.0-beta.1, newer than the latest release 1.7.0. " +
                        "Settings never goes back to an older release",
                    substring = true,
                ),
                useUnmergedTree = true,
            ).assertExists()
            showsNo("You're on the latest release.")
            onNode(button("Install update")).assertDoesNotExist()
        }

    @Test
    fun aDevelopmentBuildShowsItsCommitAndBranchAndNoticeInsteadOfUpToDate() =
        runTest {
            val commit = "0123456789abcdef0123456789abcdef01234567"
            val running = UpdatesStates.upToDate.running.copy(commit = commit, branch = "feature/lists")
            show(UpdatesStates.loaded(UpdatesStates.upToDate.copy(running = running)))

            shows("0123456")
            shows("feature/lists")
            shows("Development build")
            shows("This is a development build from a branch. Releases aren't offered to it.")
            showsNo("You're on the latest release.")

            onNode(hasTestTag("commit-link")).performClick()

            assertEquals(listOf("open-commit https://github.com/nothomealone/nothomealone/commit/$commit"), events)
        }

    @Test
    fun noReleaseYetSaysSo() =
        runTest {
            show(UpdatesStates.loaded(UpdatesStates.noRelease))

            shows("No release has been found yet. Check now asks GitHub.")
            shows("None found yet")
            shows("Never")
        }

    @Test
    fun aRunInProgressShowsItsStepAndTicksTheStepsDone() =
        runTest {
            show(UpdatesStates.loaded(card = UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.BackingUp), serverAway = false)))

            shows("Installing version 1.7.0")
            shows("Step 3 of 5: Backing up")
            assertEquals(2, onAllNodes(hasTestTag("step-done"), useUnmergedTree = true).fetchSemanticsNodes().size)
            showsNo("The server is restarting. This page waits for it to come back.")
        }

    @Test
    fun whileTheServerIsAwayItIsRestarting() =
        runTest {
            show(UpdatesStates.loaded(card = UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.Installing), serverAway = true)))

            shows("Step 5 of 5: Restarting")
            shows("The server is restarting. This page waits for it to come back.")
        }

    @Test
    fun rollingBackSaysSo() =
        runTest {
            show(UpdatesStates.loaded(card = UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.RollingBack), serverAway = true)))

            shows("The new version didn't work, so the version before is being put back.")
            showsNo("The server is restarting. This page waits for it to come back.")
        }

    @Test
    fun aRolledBackRunShowsItsReasonAndDone() =
        runTest {
            show(UpdatesStates.loaded(card = UpdateCard.Result(UpdatesStates.rolledBack)))

            shows("Version 1.7.0 didn't start, so the version before is back.")
            shows("The new version didn't start.")
            showsNo("sudo nothomealone update-recover")
            onNode(button("Done")).performClick()

            assertEquals(listOf("done"), events)
        }

    @Test
    fun aFailedRollbackGivesTheRecoveryCommand() =
        runTest {
            val run = UpdatesStates.ended(UpdateRunState.RolledBack, UpdateRunReason.RollbackFailed)
            show(UpdatesStates.loaded(card = UpdateCard.Result(run)))

            shows("Putting the version before back failed. Run update-recover on the server.")
            shows("sudo nothomealone update-recover")
        }

    @Test
    fun aFailedRunChangedNothing() =
        runTest {
            show(UpdatesStates.loaded(card = UpdateCard.Result(UpdatesStates.ended(UpdateRunState.Failed, UpdateRunReason.BadSignature))))

            shows("Version 1.7.0 wasn't installed. Nothing changed.")
            shows("The release's signature didn't match the signing keys.")
        }

    @Test
    fun aMigrationsMissingRunNamesTheReleaseThatDidNotInstall() =
        runTest {
            val run = UpdatesStates.ended(UpdateRunState.Failed, UpdateRunReason.MigrationsMissing)
            show(UpdatesStates.loaded(card = UpdateCard.Result(run)))

            shows(
                "1.7.0 doesn't know some of this database's changes (likely from a beta), so it wasn't installed. " +
                    "Nothing changed; the server keeps running.",
            )
        }

    @Test
    fun aLostServerOffersTryAgain() =
        runTest {
            show(UpdatesStates.loaded(card = UpdateCard.Lost))

            shows("The server hasn't answered for 10 minutes. Check it on the server, then try again.")
            onNode(button("Try again")).performClick()

            assertEquals(listOf("follow again"), events)
        }

    @Test
    fun aLoadErrorOffersTryAgain() =
        runTest {
            show(UpdatesUiState(overview = LoadState.Error(IOException("offline"))))

            shows("Couldn't load the updates.")
            onNode(button("Try again")).performClick()
            waitForIdle()

            assertEquals(listOf("refresh"), events)
        }

    @Test
    fun theSkeletonShowsWhileItFirstLoads() =
        runTest {
            show(UpdatesUiState())

            onNode(hasTestTag("updates-skeleton"), useUnmergedTree = true).assertExists()
        }

    @Test
    fun installUpdateFollowsTheRunToItsResultAndDoneReturnsToTheCard() =
        runTest {
            val repository =
                FakeUpdatesRepository().apply {
                    installAnswer = UpdatesStates.running(UpdateRunStep.Installing)
                    runAnswers += { UpdatesStates.succeeded }
                }
            showScreen(repository)

            onNode(button("Install update")).performClick()
            waitFor(hasText("Step 4 of 5: Installing"))
            // The next poll, two seconds on, finds it done.
            waitUntil(timeoutMillis = 10_000) { onAllNodes(hasText("Version 1.7.0 is installed.")).fetchSemanticsNodes().isNotEmpty() }

            onNode(button("Done")).performClick()
            waitFor(button("Install update"))
        }

    private object NoNavigation : ShellNavigator {
        override fun push(route: Any) = Unit

        override fun back() = Unit

        override fun openModule(moduleKey: String) = Unit

        override fun openNotifications() = Unit

        override fun openLink(path: String) = Unit
    }

    private object NoBrowser : BrowserLauncher {
        override fun openInTab(url: String) = true

        override fun openExternally(url: String) = true
    }

    /** The clipboard, which keeps each text copied. */
    @OptIn(ExperimentalComposeUiApi::class)
    private class RecordingClipboard : Clipboard {
        val copied = mutableListOf<String>()

        override suspend fun getClipEntry(): ClipEntry? = null

        override suspend fun setClipEntry(clipEntry: ClipEntry?) {
            val selection = clipEntry?.nativeClipEntry as StringSelection
            copied += selection.getTransferData(DataFlavor.stringFlavor) as String
        }

        @Suppress("OVERRIDE_DEPRECATION")
        override val nativeClipboard: NativeClipboard get() = error("The tests have no system clipboard")
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 2400
    }
}
