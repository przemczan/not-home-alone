package com.nothomealone.notes.ui.history

import androidx.compose.runtime.Composable
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesHost
import com.nothomealone.notes.NotesHostState
import com.nothomealone.notes.NotesStates
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.notes.ui.NotesClock
import io.ktor.http.Headers
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals

/** One version of a note, read from its history. */
@OptIn(ExperimentalTestApi::class)
class NoteVersionContentTest {
    private val events = mutableListOf<String>()

    private fun ComposeUiTest.showVersion(uiState: NoteVersionUiState) {
        setContent {
            NotesHost(FakeNotesRepository()) { host ->
                VersionScene(
                    host,
                    uiState,
                    NoteVersionActions(onRestore = { events += "restore $it" }, onOpenNote = { events += "open the note" }),
                )
            }
        }
        waitForIdle()
    }

    @Test
    fun anOlderVersionIsReadAndRestoredWithoutAQuestion() =
        runComposeUiTest {
            showVersion(versionState())

            onNode(hasText("Wi-Fi and alarm codes · saved by Anna")).assertExists()
            onNode(hasText("Change the Wi-Fi password")).assertExists()
            onNode(hasTestTag("note-version-restore")).performClick()

            assertEquals(listOf("restore Monday, 21:05"), events)
        }

    @Test
    fun theCurrentVersionSaysSoAndOpensTheNote() =
        runComposeUiTest {
            showVersion(versionState(versionId = "v14"))

            onNode(hasText("You · as it is now")).assertExists()
            onNode(hasTestTag("note-version-restore")).assertDoesNotExist()
            onNode(hasText("Open the note")).performClick()

            assertEquals(listOf("open the note"), events)
        }

    @Test
    fun whoMayNotRestoreIsNotOfferedIt() =
        runComposeUiTest {
            showVersion(versionState(permissions = NotesStates.viewer))

            onNode(hasTestTag("note-version-text")).assertExists()
            onNode(hasTestTag("note-version-restore")).assertDoesNotExist()
        }

    @Test
    fun aVersionDroppedSinceItLoadedSaysSoRatherThanItsOldCopy() =
        runComposeUiTest {
            val notFound = ApiProblemException(ApiProblem(type = "/problems/not-found", title = "Not found", status = 404), Headers.Empty)
            showVersion(
                versionState().copy(version = LoadState.Content(NotesStates.noteVersion(), NotesStates.LOADED_AT, staleError = notFound)),
            )

            onNode(hasText("This version is no longer in the history.")).assertExists()
            onNode(hasTestTag("note-version-text")).assertDoesNotExist()
            onNode(hasTestTag("note-version-restore")).assertDoesNotExist()
        }
}

/** A version of note `n1`, loaded, as seen with [permissions]. */
internal fun versionState(
    versionId: String = "v12",
    permissions: NotesPermissions = NotesStates.owner,
) = NoteVersionUiState(
    versionId = versionId,
    note = LoadState.Content(NotesStates.note(), NotesStates.LOADED_AT),
    versions = LoadState.Content(NotesStates.versions, NotesStates.LOADED_AT),
    version = LoadState.Content(NotesStates.noteVersion(NotesStates.versions.first { it.id == versionId }), NotesStates.LOADED_AT),
    members = NotesStates.members,
    permissions = permissions,
)

/** The version as [NoteVersionScreen] draws it, without its view model. */
@Composable
internal fun VersionScene(
    host: NotesHostState,
    uiState: NoteVersionUiState,
    actions: NoteVersionActions = NoteVersionActions(),
) = NoteVersionContent(
    uiState = uiState,
    guard = host.guard,
    snackbar = host.snackbar,
    actions = actions,
    timeZone = TimeZone.UTC,
    clock = NotesClock,
)
