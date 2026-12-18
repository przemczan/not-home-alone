package com.nothomealone.notes.ui.history

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesHost
import com.nothomealone.notes.NotesStates
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.ui.components.hasRole
import com.nothomealone.waitFor
import io.ktor.http.Headers
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals

/** The history's own behaviour (design 8.5), on its Content with a fixed state. */
@OptIn(ExperimentalTestApi::class)
class NoteHistoryScreenTest {
    private val repository =
        FakeNotesRepository(versions = NotesStates.versions).apply {
            versionState.value = LoadState.Content(NotesStates.noteVersion(), NotesStates.LOADED_AT)
        }
    private val restored = mutableListOf<String>()

    private fun ComposeUiTest.showHistory(permissions: NotesPermissions = NotesStates.owner) {
        setContent {
            NotesHost(repository) { host ->
                NoteHistoryScreenContent(
                    uiState = historyState(permissions),
                    version = { repository.version("n1", it) },
                    guard = host.guard,
                    snackbar = host.snackbar,
                    now = NotesStates.NOW,
                    actions = NoteHistoryActions(onRestore = { restored += it }),
                    timeZone = TimeZone.UTC,
                )
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.openVersion(id: String) {
        onNode(hasTestTag("note-version-$id")).performClick()
        waitFor(hasTestTag("note-version-sheet"))
        waitForIdle()
    }

    @Test
    fun listsTheVersionsWithCurrentAndWhatARestoreBroughtBack() =
        runComposeUiTest {
            showHistory()

            onNode(hasText("Version 14")).assertExists()
            onNode(hasText("Current")).assertExists()
            onNode(hasText("Anna Nowak, 15 Dec, 09:15")).assertExists()
            onNode(hasText("Restored version 8 · Anna Nowak, 13 Dec, 18:02")).assertExists()
        }

    @Test
    fun tappingAVersionOpensItReadOnly() =
        runComposeUiTest {
            showHistory()

            openVersion("v12")

            onNode(hasTestTag("note-version-body")).assertExists()
            onNode(hasText("Change the Wi-Fi password")).assertExists()
            onNode(hasTestTag("note-version-restore")).assertExists()
        }

    @Test
    fun restoreIsHiddenWithoutPermission() =
        runComposeUiTest {
            showHistory(permissions = NotesStates.viewer)

            openVersion("v12")

            onNode(hasTestTag("note-version-body")).assertExists()
            onNode(hasTestTag("note-version-restore")).assertDoesNotExist()
        }

    @Test
    fun restoreIsHiddenOnTheCurrentVersion() =
        runComposeUiTest {
            showHistory()

            openVersion("v14")

            onNode(hasText("This is the note as it is now.")).assertExists()
            onNode(hasTestTag("note-version-restore")).assertDoesNotExist()
        }

    @Test
    fun aVersionDroppedSinceSaysSo() =
        runComposeUiTest {
            repository.versionState.value =
                LoadState.Error(
                    ApiProblemException(ApiProblem(type = "/problems/not-found", title = "Not found", status = 404), Headers.Empty),
                )
            showHistory()

            openVersion("v12")

            onNode(hasTestTag("note-version-not-found")).assertExists()
            onNode(hasTestTag("note-version-restore")).assertDoesNotExist()
        }

    @Test
    fun aVersionLoadedBeforeAndDroppedSinceSaysSoRatherThanItsOldCopy() =
        runComposeUiTest {
            repository.versionState.value =
                LoadState.Content(
                    NotesStates.noteVersion(),
                    NotesStates.LOADED_AT,
                    staleError =
                        ApiProblemException(ApiProblem(type = "/problems/not-found", title = "Not found", status = 404), Headers.Empty),
                )
            showHistory()

            openVersion("v12")

            onNode(hasTestTag("note-version-not-found")).assertExists()
            onNode(hasTestTag("note-version-body")).assertDoesNotExist()
            onNode(hasTestTag("note-version-restore")).assertDoesNotExist()
        }

    @Test
    fun restoreAsksInADialogThenRestores() =
        runComposeUiTest {
            showHistory()
            openVersion("v12")

            // The sheet's footer runs past the test window's bottom: it is tapped through its click action.
            onNode(hasTestTag("note-version-restore")).performSemanticsAction(SemanticsActions.OnClick)
            waitFor(hasText("Restore this version?"))
            onNode(hasText("Restore") and hasRole(Role.Button)).performClick()
            waitForIdle()

            assertEquals(listOf("v12"), restored)
        }

    @Test
    fun cancelInTheDialogRestoresNothing() =
        runComposeUiTest {
            showHistory()
            openVersion("v12")

            // The sheet's footer runs past the test window's bottom: it is tapped through its click action.
            onNode(hasTestTag("note-version-restore")).performSemanticsAction(SemanticsActions.OnClick)
            waitFor(hasText("Restore this version?"))
            onNode(hasText("Cancel") and hasRole(Role.Button)).performClick()
            waitForIdle()

            assertEquals(emptyList(), restored)
        }
}

/** Note `n1`'s history as on design 8.5, seen with [permissions]. */
internal fun historyState(permissions: NotesPermissions = NotesStates.owner) =
    NoteHistoryUiState(
        note = LoadState.Content(NotesStates.note(), NotesStates.LOADED_AT),
        versions = LoadState.Content(NotesStates.versions, NotesStates.LOADED_AT),
        members = NotesStates.members,
        permissions = permissions,
    )
