package com.nothomealone.settings.backups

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
import com.nothomealone.data.cache.LoadState
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import java.awt.datatransfer.DataFlavor
import java.awt.datatransfer.StringSelection
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Settings › Backups (15.1, 15.5): its content with fixed states, and the screen on its ViewModel, in Warsaw. */
@OptIn(ExperimentalTestApi::class)
class BackupsScreenTest {
    private val events = mutableListOf<String>()
    private val clipboard = RecordingClipboard()

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    private fun runTest(block: ComposeUiTest.() -> Unit) = runDesktopComposeUiTest(width = WIDTH, height = HEIGHT, block = block)

    private fun ComposeUiTest.show(uiState: BackupsUiState) {
        setContent {
            CompositionLocalProvider(LocalClipboard provides clipboard) {
                NhaTheme {
                    BackupsContent(
                        uiState = uiState,
                        actions =
                            BackupsActions(
                                onRefresh = { events += "refresh" },
                                onBackUpNow = { events += "back up now" },
                            ),
                        snackbar = rememberSnackbarHostState(),
                        timeZone = BackupsStates.timeZone,
                    )
                }
            }
        }
        waitForIdle()
    }

    /** The screen on a ViewModel over [repository], as the app shows it. */
    private fun ComposeUiTest.showScreen(repository: FakeBackupsRepository) {
        val viewModel = BackupsViewModel(repository)
        setContent {
            NhaTheme { BackupsScreen(navigator = NoNavigation, viewModel = viewModel) }
        }
        waitFor(button("Back up now"))
    }

    private fun ComposeUiTest.shows(text: String) {
        assertTrue(onAllNodes(hasText(text), useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty(), "No \"$text\"")
    }

    @Test
    fun aHealthyBackupShowsEveryCardAsTheWebDoes() =
        runTest {
            show(BackupsStates.loaded())

            shows("18 December 2026, 03:00, 412 MB")
            shows("19 December 2026, 03:00")
            shows("Daily")
            shows("Before an update")
            shows("2 November 2026, 21:14, 398 MB")
            shows("sudo nothomealone restore /var/lib/nothomealone/backups/daily-20261218T020000000Z")
            shows("/mnt/usb-backup")
            shows("812 GB")
            shows("18 December 2026, 03:04")
            shows("120 GB")
            shows("5 GB")
            onNode(hasTestTag("backups-failing")).assertDoesNotExist()
            onNode(hasTestTag("below-reserve")).assertDoesNotExist()
            onNode(hasText("Command to set the folder"), useUnmergedTree = true).assertDoesNotExist()
        }

    @Test
    fun aFailingBackupLeadsWithItsDayAndShowsTheSetCommandAndTheReserve() =
        runTest {
            show(BackupsStates.loaded(BackupsStates.failing))

            shows("The daily backup of 17 December 2026 failed")
            shows("The snapshot couldn't be taken. The server's log says why.")
            shows("Failed")
            shows("No space left on device")
            shows("Not set")
            shows("None yet")
            shows(
                "Once a folder on another disk is set, every daily backup is copied there. " +
                    "Add the optional backup mount from the Compose file, then set the folder with this command:",
            )
            shows("docker compose exec nothomealone nothomealone backup-target <folder>")
            shows("Free space is below the reserve: uploads are refused until more space is free.")
        }

    @Test
    fun backUpNowCallsItsAction() =
        runTest {
            show(BackupsStates.loaded())

            onNode(button("Back up now")).performClick()

            assertEquals(listOf("back up now"), events)
        }

    @Test
    fun whileBackingUpTheButtonSaysSoAndWaits() =
        runTest {
            show(BackupsStates.loaded(backingUp = true))

            onNode(hasTestTag("back-up-now")).assertIsNotEnabled()
            shows("Backing up…")
        }

    @Test
    fun backUpNowSaysSnapshotTaken() =
        runTest {
            showScreen(FakeBackupsRepository())

            onNode(button("Back up now")).performClick()

            waitFor(hasText("Snapshot taken."))
        }

    @Test
    fun aBackupAlreadyRunningShowsTheBusyAlertInTheCard() =
        runTest {
            showScreen(FakeBackupsRepository().apply { backUpFailure = BackupsStates.problem(BackupProblems.BUSY) })

            onNode(button("Back up now")).performClick()

            waitFor(hasText("A backup is already running. Try again once it is done.") and hasAnyAncestor(hasTestTag("backups-on-server")))
        }

    @Test
    fun aFailedSnapshotShowsTheFailedAlert() =
        runTest {
            show(BackupsStates.loaded(error = BackUpNowError.Failed))

            shows("The snapshot failed. The server's log says why.")
        }

    @Test
    fun copyPutsTheRestoreCommandOnTheClipboard() =
        runTest {
            show(BackupsStates.loaded())

            onNode(hasTestTag("command-copy") and hasAnyAncestor(hasTestTag("snapshot-${BackupsStates.beforeUpdate.name}")))
                .performClick()
            waitForIdle()

            assertEquals(listOf("sudo nothomealone restore /var/lib/nothomealone/backups/pre-update-20261102T201400000Z"), clipboard.copied)
        }

    @Test
    fun aLoadErrorOffersTryAgain() =
        runTest {
            show(BackupsUiState(status = LoadState.Error(IOException("offline"))))

            shows("Couldn't load the backups.")
            onNode(button("Try again")).performClick()
            waitForIdle()

            assertEquals(listOf("refresh"), events)
        }

    @Test
    fun theSkeletonShowsWhileItFirstLoads() =
        runTest {
            show(BackupsUiState())

            onNode(hasTestTag("backups-skeleton"), useUnmergedTree = true).assertExists()
            onNode(button("Back up now")).assertDoesNotExist()
        }

    private object NoNavigation : ShellNavigator {
        override fun push(route: Any) = Unit

        override fun back() = Unit

        override fun openModule(moduleKey: String) = Unit

        override fun openNotifications() = Unit

        override fun openLink(path: String) = Unit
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
