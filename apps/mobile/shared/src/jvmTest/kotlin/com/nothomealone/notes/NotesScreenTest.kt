package com.nothomealone.notes

import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.links.StoredLink
import com.nothomealone.live.LiveEvent
import com.nothomealone.live.LiveEventStream
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.data.NoteSummary
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.notes.data.NotesPlace
import com.nothomealone.notes.ui.NoteGone
import com.nothomealone.notes.ui.NoteScreenContent
import com.nothomealone.notes.ui.NoteViewModel
import com.nothomealone.notes.ui.NotesContent
import com.nothomealone.notes.ui.NotesListActions
import com.nothomealone.notes.ui.NotesPlaceContent
import com.nothomealone.shell.itemactions.FakeSendToChat
import com.nothomealone.ui.components.hasRole
import com.nothomealone.waitFor
import io.ktor.http.Headers
import kotlinx.coroutines.flow.flowOf
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlin.test.Test
import kotlin.test.assertEquals

/** The notes screens' own behaviour (design 8.1, 8.2 and 8.7), on their Content with a fixed state. */
@OptIn(ExperimentalTestApi::class)
class NotesScreenTest {
    private val repository = FakeNotesRepository()
    private val events = mutableListOf<String>()
    private lateinit var sendToChat: FakeSendToChat

    private fun ComposeUiTest.showNotes(
        permissions: NotesPermissions = NotesStates.owner,
        notes: List<NoteSummary> = NotesStates.notes,
        folders: List<NoteFolder> = NotesStates.folders,
        chatOn: Boolean = true,
    ) {
        setContent {
            NotesHost(repository, chatOn = chatOn) { host ->
                sendToChat = host.sendToChat
                NotesContent(
                    uiState = NotesStates.listState(notes = notes, permissions = permissions, folders = folders),
                    changes = host.changes,
                    guard = host.guard,
                    snackbar = host.snackbar,
                    navigator = host.navigator,
                    itemActionRouter = host.itemActionRouter,
                    now = NotesStates.NOW,
                    actions =
                        NotesListActions(
                            onOpenPlace = { events += "open $it" },
                            onNewNote = { events += "new note" },
                            onNewChecklist = { events += "new checklist" },
                        ),
                )
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.openActions(noteId: String) {
        onNode(hasTestTag("note-card-$noteId")).performTouchInput { longClick() }
        waitFor(hasTestTag("note-action-archive"))
        waitForIdle()
    }

    private fun ComposeUiTest.assertActions(
        shown: List<String>,
        hidden: List<String>,
    ) {
        shown.forEach { onNode(hasTestTag("note-action-$it")).assertExists("$it should show") }
        hidden.forEach { onNode(hasTestTag("note-action-$it")).assertDoesNotExist() }
    }

    private fun ComposeUiTest.waitForCalls(vararg calls: String) {
        waitUntil(timeoutMillis = 5_000) { repository.calls == calls.toList() }
    }

    @Test
    fun viewOnlyMayPinMoveArchiveAndCopyTheLinkOnly() =
        runComposeUiTest {
            showNotes(permissions = NotesStates.viewer, notes = listOf(NotesStates.notes[0]))

            openActions("n1")

            assertActions(shown = listOf("pin", "move", "archive", "copy-link"), hidden = listOf("colour", "share", "delete", "history"))
        }

    @Test
    fun theOwnerWithEditMayDoEverything() =
        runComposeUiTest {
            showNotes(notes = listOf(NotesStates.notes[1]))

            openActions("n2")

            assertActions(shown = listOf("pin", "move", "colour", "share", "archive", "copy-link", "delete"), hidden = listOf("history"))
        }

    @Test
    fun aParentDeletesAnotherMembersSharedNoteButMayNotShareIt() =
        runComposeUiTest {
            // Parent-teacher meeting is Tomek's, shared with the family.
            showNotes(notes = listOf(NotesStates.notes[2]))

            openActions("n3")

            assertActions(shown = listOf("pin", "move", "colour", "archive", "copy-link", "delete"), hidden = listOf("share"))
        }

    @Test
    fun aSharedNoteOffersSendToChatWhichOpensOnTheNote() =
        runComposeUiTest {
            showNotes(notes = listOf(NotesStates.notes[0]))
            openActions("n1")

            onNode(hasTestTag("note-action-item-action") and hasText("Send to chat"))
                .performSemanticsAction(SemanticsActions.OnClick)

            waitUntil(timeoutMillis = 5_000) { sendToChat.openedOn.isNotEmpty() }
            assertEquals(listOf(ActionItem(StoredLink(ModuleKeys.NOTES, "n1"), "Wi-Fi and alarm codes")), sendToChat.openedOn)
        }

    @Test
    fun aPrivateNoteIsNotOfferedToChat() =
        runComposeUiTest {
            showNotes(notes = listOf(NotesStates.notes[1]))

            openActions("n2")

            assertActions(shown = listOf("copy-link"), hidden = listOf("item-action"))
        }

    @Test
    fun whileChatIsOffNoNoteIsOfferedToIt() =
        runComposeUiTest {
            showNotes(notes = listOf(NotesStates.notes[0]), chatOn = false)

            openActions("n1")

            assertActions(shown = listOf("copy-link"), hidden = listOf("item-action"))
        }

    @Test
    fun archivingOffersUndoWhichUnarchives() =
        runComposeUiTest {
            showNotes(notes = listOf(NotesStates.notes[0]))
            openActions("n1")

            onNode(hasTestTag("note-action-archive")).performClick()
            waitFor(hasText("Wi-Fi and alarm codes archived."))
            assertEquals(listOf("archiveNote n1"), repository.calls)

            onNode(hasText("Undo") and hasRole(Role.Button)).performClick()

            waitForCalls("archiveNote n1", "unarchiveNote n1")
        }

    @Test
    fun deletingTheNoteAsksFirst() =
        runComposeUiTest {
            showNotes(notes = listOf(NotesStates.notes[1]))
            openActions("n2")

            // The sheet runs past the test window's bottom: its last row is tapped through its click action.
            onNode(hasTestTag("note-action-delete")).performSemanticsAction(SemanticsActions.OnClick)
            waitFor(hasText("Delete Christmas presents?"))
            waitForIdle()
            assertEquals(emptyList(), repository.calls)

            onNode(hasText("Delete the note") and hasRole(Role.Button)).performClick()

            waitForCalls("deleteNote n2")
        }

    @Test
    fun withEditTheListOffersNewNoteAndNewChecklist() =
        runComposeUiTest {
            showNotes()

            onNode(hasTestTag("notes-fab")).performClick()
            onNode(hasTestTag("notes-new-checklist")).performClick()
            waitForIdle()

            assertEquals(listOf("new note", "new checklist"), events)
        }

    @Test
    fun viewOnlyHasNoNewNoteNorNewChecklist() =
        runComposeUiTest {
            showNotes(permissions = NotesStates.viewer)

            onNode(hasTestTag("note-card-n1")).assertExists()
            onNode(hasTestTag("notes-fab")).assertDoesNotExist()
            onNode(hasTestTag("notes-new-checklist")).assertDoesNotExist()
        }

    @Test
    fun withNoNotesViewOnlyIsToldThereAreNoneToSeeAndOffersNoNewNote() =
        runComposeUiTest {
            showNotes(permissions = NotesStates.viewer, notes = emptyList())

            waitFor(hasTestTag("notes-empty"))
            onNode(hasText("There are no notes to see yet."), useUnmergedTree = true).assertExists()
            onNode(hasTestTag("notes-fab")).assertDoesNotExist()
        }

    @Test
    fun withNoNotesEditOffersNewNoteAsTheFloatingButton() =
        runComposeUiTest {
            showNotes(notes = emptyList())

            waitFor(hasTestTag("notes-empty"))
            onNode(hasTestTag("notes-fab")).performClick()
            waitForIdle()

            assertEquals(listOf("new note"), events)
        }

    @Test
    fun withNoNotesAndNoFoldersTheArchiveIsStillInReach() =
        runComposeUiTest {
            showNotes(notes = emptyList(), folders = emptyList())

            waitFor(hasTestTag("notes-empty"))
            onNode(hasTestTag("notes-archive")).performClick()
            waitForIdle()

            assertEquals(listOf("open ${NotesPlace.Archive}"), events)
        }

    @Test
    fun searchFiltersTheLoadedNotes() =
        runComposeUiTest {
            showNotes()

            onNode(hasTestTag("notes-search")).performClick()
            waitFor(hasTestTag("notes-search-field"))
            onNode(hasSetTextAction()).performTextInput("plumber")
            waitForIdle()

            onNode(hasTestTag("note-card-n5")).assertExists()
            onNode(hasTestTag("note-card-n1")).assertDoesNotExist()

            onNode(hasSetTextAction()).performTextReplacement("zzz")
            waitFor(hasTestTag("notes-no-matches"))
        }

    @Test
    fun deletingAFolderAsksFirstThenGoesBack() =
        runComposeUiTest {
            setContent {
                NotesHost(repository) { host ->
                    NotesPlaceContent(
                        place = NotesPlace.Folder("f1"),
                        uiState = NotesStates.listState(notes = NotesStates.notes.filter { it.folderId == "f1" }),
                        changes = host.changes,
                        guard = host.guard,
                        snackbar = host.snackbar,
                        navigator = host.navigator,
                        itemActionRouter = host.itemActionRouter,
                        now = NotesStates.NOW,
                        actions = NotesListActions(onBack = { events += "back" }),
                    )
                }
            }
            waitForIdle()

            onNode(hasContentDescription("More options") and hasRole(Role.Button)).performClick()
            waitFor(hasTestTag("folder-action-delete"))
            onNode(hasTestTag("folder-action-delete")).performClick()
            waitFor(hasText("Delete the folder Home?"))
            assertEquals(emptyList(), repository.calls)

            onNode(hasText("Delete") and hasRole(Role.Button)).performClick()

            waitForCalls("deleteFolder f1")
            waitUntil(timeoutMillis = 5_000) { events == listOf("back") }
            onNode(hasText("Delete the folder Home?")).assertDoesNotExist()
        }

    @Test
    fun aNoteNoLongerSharedSaysSoInItsPlace() =
        runComposeUiTest {
            setContent {
                NotesHost(repository) { host ->
                    NoteScreenContent(
                        uiState = NotesStates.noteState().copy(gone = NoteGone.NoLongerShared),
                        changes = host.changes,
                        guard = host.guard,
                        snackbar = host.snackbar,
                        navigator = host.navigator,
                        itemActionRouter = host.itemActionRouter,
                        noteLink = { "" },
                        onBack = {},
                        onRefresh = {},
                        onDelete = {},
                    )
                }
            }

            waitFor(hasTestTag("note-gone"))
            onNode(hasText("This note is no longer shared."), useUnmergedTree = true).assertExists()
            onNode(hasTestTag("note-more")).assertDoesNotExist()
        }

    @Test
    fun aNoteLoadedBeforeThatNoLongerLoadsIsNotAvailableRatherThanItsOldCopy() =
        runComposeUiTest {
            val notFound = ApiProblemException(ApiProblem(type = "/problems/not-found", title = "Not found", status = 404), Headers.Empty)
            val deletedSince = LoadState.Content(NotesStates.note(), NotesStates.LOADED_AT, staleError = notFound)
            setContent {
                NotesHost(repository) { host ->
                    NoteScreenContent(
                        uiState = NotesStates.noteState().copy(note = deletedSince),
                        changes = host.changes,
                        guard = host.guard,
                        snackbar = host.snackbar,
                        navigator = host.navigator,
                        itemActionRouter = host.itemActionRouter,
                        noteLink = { "" },
                        onBack = {},
                        onRefresh = {},
                        onDelete = {},
                    )
                }
            }

            waitFor(hasText("Not available"))
            onNode(hasTestTag("note-more")).assertDoesNotExist()
        }

    @Test
    fun theOpenNoteGoesWhenItsOwnerMakesItPrivate() =
        runComposeUiTest {
            val liveEvents = LiveEventStream()
            val tomeksNote = FakeNotesRepository(note = NotesStates.note(id = "n3", title = "Parent-teacher meeting", ownerId = "m2"))
            val model = NoteViewModel("n3", tomeksNote, NotesStates.membersRepository, liveEvents, flowOf(NotesStates.owner), AppScope())
            setContent {
                val uiState by model.uiState.collectAsState()
                NotesHost(tomeksNote) { host ->
                    NoteScreenContent(
                        uiState = uiState,
                        changes = host.changes,
                        guard = host.guard,
                        snackbar = host.snackbar,
                        navigator = host.navigator,
                        itemActionRouter = host.itemActionRouter,
                        noteLink = { "" },
                        onBack = {},
                        onRefresh = {},
                        onDelete = {},
                    )
                }
            }
            waitFor(hasText("Parent-teacher meeting"))
            onNode(hasTestTag("note-gone")).assertDoesNotExist()

            runOnUiThread {
                liveEvents.emit(
                    LiveEvent(
                        type = NotesEvents.NOTE_HIDDEN,
                        occurredAt = "2026-12-16T12:00:00Z",
                        fields = buildJsonObject { put("noteId", JsonPrimitive("n3")) },
                    ),
                )
            }

            waitFor(hasTestTag("note-gone"))
            onNode(hasText("This note is no longer shared."), useUnmergedTree = true).assertExists()
        }
}
