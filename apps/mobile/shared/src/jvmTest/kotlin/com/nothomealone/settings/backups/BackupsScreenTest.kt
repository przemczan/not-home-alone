package com.nothomealone.settings.backups

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.settings.RecordingClipboard
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.CompletableDeferred
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals

/** Backups: its content with fixed states, and the screen on its ViewModel, on 18 December 2026 in Warsaw. */
@OptIn(ExperimentalTestApi::class)
class BackupsScreenTest {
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
                        clock = BackupsStates.clock,
                    )
                }
            }
        }
        waitForIdle()
    }

    @Test
    fun aHealthyBackupSaysWhenItWasAndWhatIsKeptWhere() =
        runTest {
            show(BackupsStates.loaded())

            shows("Last night at 03:00", "/mnt/usb-backup", "812 GB free", "Next at 03:00")
            onNode(button("Last night") and hasText("03:00 · Daily") and hasText("412 MB")).assertExists()
            onNode(button("Monday 2 November") and hasText("21:14 · Before an update")).assertExists()
            onNode(hasText("120 GB") and hasText("Uploads stop below 5 GB")).assertExists()

            open("Back up now")
            assertEquals(listOf("back up now"), events)
        }

    @Test
    fun aSnapshotGivesTheCommandThatPutsItBack() =
        runTest {
            show(BackupsStates.loaded())

            open("Monday 2 November")
            shows("21:14 · Before an update · 398 MB")
            open("Copy the command")

            assertEquals(listOf("sudo nothomealone restore ${BackupsStates.beforeUpdate.path}"), clipboard.copied)
            shows("Command copied")
        }

    @Test
    fun aMissingDiskLeadsToTheFolderItsLastCopyAndItsCommand() =
        runTest {
            show(BackupsStates.loaded(BackupsStates.diskGone))

            shows("Last night's copy failed", "The last copy failed")
            open("The folder's disk isn't connected")

            shows("Last copy · Skipped · The disk isn't mounted.", "Unknown", "sudo nothomealone backup-target /mnt/usb-backup")
        }

    @Test
    fun aFailedSnapshotSaysWhyAndNoFolderLeadsToSettingOne() =
        runTest {
            show(BackupsStates.loaded(BackupsStates.failing))

            shows(
                "The snapshot couldn't be taken. The server's log says why.\nNo space left on device",
                "Free space is below the reserve: uploads are refused until more space is free.",
            )
            open("Set a folder")

            shows("docker compose exec nothomealone nothomealone backup-target <folder>")
        }

    @Test
    fun beforeTheFirstBackupItSaysWhenItComes() =
        runTest {
            show(BackupsStates.loaded(BackupsStates.new))

            shows("None yet · first one at 03:00", "No backups yet", "Set a folder")
        }

    @Test
    fun manySnapshotsFoldAfterFive() =
        runTest {
            show(BackupsStates.loaded(BackupsStates.many))

            showsNo("Monday 2 November")
            open("3 more in Backups")
            shows("Monday 2 November")
        }

    @Test
    fun offlineItCantBackUpAndSaysWhy() =
        runTest {
            show(BackupsStates.loaded(offline = true))

            onNode(button("You're offline. Back up when you're back online")).assertIsNotEnabled()
        }

    @Test
    fun aLoadErrorOffersTryAgain() =
        runTest {
            show(BackupsUiState(status = LoadState.Error(IOException("offline"))))

            shows("The backups can't be loaded")
            open("Try again")

            assertEquals(listOf("refresh"), events)
        }

    @Test
    fun backUpNowShowsItsStepThenSaysTheSnapshotIsTakenOrWhyNot() =
        runTest {
            val gate = CompletableDeferred<Unit>()
            val repository = FakeBackupsRepository().apply { backUpGate = gate }
            val viewModel = BackupsViewModel(repository, OfflineState(JvmNetworkMonitor()))
            setContent { NhaTheme { BackupsScreen(navigator = Navigation(), viewModel = viewModel) } }
            waitFor(button("Back up now"))

            clickOnUiThread(button("Back up now"))
            waitFor(hasText("Take a snapshot"))
            shows("Backing up the server", "You can leave this screen")
            gate.complete(Unit)
            waitFor(hasText("Snapshot taken."))

            repository.backUpFailure = BackupsStates.problem(BackupProblems.BUSY)
            waitFor(button("Back up now"))
            clickOnUiThread(button("Back up now"))
            waitFor(hasText("A backup is already running. Try again once it is done."))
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

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 1400
    }
}
