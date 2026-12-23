package com.nothomealone.notes

import androidx.compose.runtime.Composable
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
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextInput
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
import com.nothomealone.notes.ui.CarriedNotices
import com.nothomealone.notes.ui.NoteAge
import com.nothomealone.notes.ui.NoteGone
import com.nothomealone.notes.ui.NoteScene
import com.nothomealone.notes.ui.NoteViewModel
import com.nothomealone.notes.ui.NotesClockTime
import com.nothomealone.notes.ui.NotesContent
import com.nothomealone.notes.ui.NotesListActions
import com.nothomealone.notes.ui.NotesNotice
import com.nothomealone.notes.ui.NotesPlaceContent
import com.nothomealone.notes.ui.notesByAge
import com.nothomealone.shell.itemactions.FakeSendToChat
import com.nothomealone.ui.components.hasRole
import com.nothomealone.waitFor
import io.ktor.http.Headers
import kotlinx.coroutines.flow.flowOf
import kotlinx.datetime.TimeZone
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

/** The notes' lists, a folder's and the archive's behaviour, on their Content with a fixed state. */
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
        offline: Boolean = false,
    ) = show(chatOn, offline) { host ->
        val uiState = NotesStates.listState(notes = notes, permissions = permissions, folders = folders)
        NotesContent(uiState, host.optionsOf(uiState), notesTime, actions)
    }

    private fun ComposeUiTest.showPlace(
        place: NotesPlace,
        notes: List<NoteSummary>,
        permissions: NotesPermissions = NotesStates.owner,
    ) = show { host ->
        val uiState = NotesStates.listState(notes = notes, permissions = permissions)
        NotesPlaceContent(place, uiState, host.optionsOf(uiState), notesTime, actions)
    }

    private fun ComposeUiTest.show(
        chatOn: Boolean = true,
        offline: Boolean = false,
        content: @Composable (NotesHostState) -> Unit,
    ) {
        setContent {
            NotesHost(repository, offline = offline, chatOn = chatOn) { host ->
                sendToChat = host.sendToChat
                content(host)
            }
        }
        waitForIdle()
    }

    private val actions =
        NotesListActions(
            onOpenNote = { events += "open note $it" },
            onOpenPlace = { events += "open $it" },
            onNewNote = { events += "new note $it" },
            onNewChecklist = { events += "new checklist" },
            onFolderDeleted = { events += "$it" },
        )

    private fun ComposeUiTest.holdRow(noteId: String) {
        onNode(hasTestTag("note-row-$noteId")).performTouchInput { longClick() }
        waitForIdle()
    }

    private fun ComposeUiTest.openOptions() {
        onNode(hasContentDescription("More options") and hasRole(Role.Button)).performClick()
        waitForIdle()
    }

    private fun ComposeUiTest.type(text: String) {
        onNode(hasSetTextAction()).performTextInput(text)
        waitForIdle()
    }

    /** A panel's button, whose row may be below the test window's fold. */
    private fun ComposeUiTest.tapButton(text: String) {
        waitFor(hasText(text) and hasRole(Role.Button))
        onNode(hasText(text) and hasRole(Role.Button)).performSemanticsAction(SemanticsActions.OnClick)
        waitForIdle()
    }

    private fun ComposeUiTest.waitForCalls(vararg calls: String) {
        waitUntil(timeoutMillis = 5_000) { repository.calls == calls.toList() }
    }

    @Test
    fun aRowOpensItsNoteAndAChipItsFolder() =
        runComposeUiTest {
            showNotes()

            onNode(hasTestTag("note-row-n3")).performClick()
            onNode(hasTestTag("notes-folder-f1")).performClick()
            waitForIdle()

            assertEquals(listOf("open note n3", "open ${NotesPlace.Folder("f1")}"), events)
        }

    @Test
    fun viewOnlyMayPinMoveArchiveAndCopyTheLinkOnly() =
        runComposeUiTest {
            showNotes(permissions = NotesStates.viewer, notes = listOf(NotesStates.notes[0]))

            holdRow("n1")

            listOf("Unpin", "Folder", "History").forEach { onNode(hasText(it) and hasRole(Role.Button)).assertExists("$it should show") }
            listOf("note-archive", "note-copy-link").forEach { onNode(hasTestTag(it)).assertExists("$it should show") }
            onNode(hasText("Colour")).assertDoesNotExist()
            listOf("note-share", "note-delete").forEach { onNode(hasTestTag(it)).assertDoesNotExist() }
        }

    @Test
    fun aParentDeletesAnotherMembersSharedNoteButMayNotShareIt() =
        runComposeUiTest {
            // Parent-teacher meeting is Tomek's, shared with the family.
            showNotes(notes = listOf(NotesStates.notes[2]))

            holdRow("n3")

            onNode(hasTestTag("note-delete")).assertExists()
            onNode(hasTestTag("note-share")).assertDoesNotExist()
        }

    @Test
    fun aSharedNoteOffersSendToChatWhichOpensOnTheNote() =
        runComposeUiTest {
            showNotes(notes = listOf(NotesStates.notes[0]))
            holdRow("n1")

            tapButton("Send to chat")

            waitUntil(timeoutMillis = 5_000) { sendToChat.openedOn.isNotEmpty() }
            assertEquals(listOf(ActionItem(StoredLink(ModuleKeys.NOTES, "n1"), "Wi-Fi and alarm codes")), sendToChat.openedOn)
        }

    @Test
    fun aPrivateNoteIsNotOfferedToChat() =
        runComposeUiTest {
            showNotes(notes = listOf(NotesStates.notes[1]))

            holdRow("n2")

            onNode(hasTestTag("note-copy-link")).assertExists()
            onNode(hasTestTag("note-item-action")).assertDoesNotExist()
        }

    @Test
    fun whileChatIsOffNoNoteIsOfferedToIt() =
        runComposeUiTest {
            showNotes(notes = listOf(NotesStates.notes[0]), chatOn = false)

            holdRow("n1")

            onNode(hasTestTag("note-copy-link")).assertExists()
            onNode(hasTestTag("note-item-action")).assertDoesNotExist()
        }

    @Test
    fun archivingOffersUndoWhichUnarchives() =
        runComposeUiTest {
            showNotes(notes = listOf(NotesStates.notes[0]))
            holdRow("n1")

            tapButton("Archive")
            waitFor(hasText("Wi-Fi and alarm codes archived."))
            assertEquals(listOf("archiveNote n1"), repository.calls)

            tapButton("Undo")

            waitForCalls("archiveNote n1", "unarchiveNote n1")
        }

    @Test
    fun deletingTheNoteAsksFirst() =
        runComposeUiTest {
            showNotes(notes = listOf(NotesStates.notes[1]))
            holdRow("n2")

            tapButton("Delete the note")
            waitFor(hasText("Delete Christmas presents?"))
            assertEquals(emptyList(), repository.calls)

            tapButton("Delete the note")

            waitForCalls("deleteNote n2")
        }

    @Test
    fun theFieldFindsANoteByItsTextOrStartsOneOfThatName() =
        runComposeUiTest {
            showNotes()

            type("plumber")
            onNode(hasTestTag("note-row-n5")).assertExists()
            tapButton("Add “plumber” as a note")

            assertEquals(listOf("new note plumber"), events)
        }

    @Test
    fun thePlusStartsAnEmptyNote() =
        runComposeUiTest {
            showNotes()

            onNode(hasContentDescription("New note")).performClick()
            waitForIdle()

            assertEquals(listOf("new note null"), events)
        }

    @Test
    fun viewOnlyFindsNotesButStartsNone() =
        runComposeUiTest {
            showNotes(permissions = NotesStates.viewer)

            onNode(hasContentDescription("New note")).assertDoesNotExist()
            type("zzz")
            waitFor(hasText("No note found"))
            onNode(hasTestTag("notes-add-typed")).assertDoesNotExist()

            // Not a click: a press takes the focus on the desktop, which it never does on a phone.
            onNode(hasContentDescription("Clear what you typed")).performSemanticsAction(SemanticsActions.OnClick)
            waitForIdle()
            openOptions()
            onNode(hasText("New checklist")).assertDoesNotExist()
        }

    @Test
    fun theOptionsLeadToTheArchiveNoFolderAndANewChecklist() =
        runComposeUiTest {
            showNotes()

            listOf("New checklist", "No folder").forEach {
                openOptions()
                tapButton(it)
            }
            openOptions()
            onNode(hasText("Archived") and hasRole(Role.RadioButton)).performClick()
            waitForIdle()

            assertEquals(listOf("new checklist", "open ${NotesPlace.NoFolder}", "open ${NotesPlace.Archive}"), events)
        }

    @Test
    fun aNewFolderIsMadeFromTheOptions() =
        runComposeUiTest {
            showNotes()
            openOptions()
            tapButton("New folder")

            onNode(hasTestTag("folder-form-name")).performTextInput("Garden")
            tapButton("Make the folder")

            waitUntil(timeoutMillis = 5_000) { repository.calls.singleOrNull()?.contains("Garden") == true }
            waitFor(hasText("Garden made"))
        }

    @Test
    fun withNoNotesTheFoldersStayInReachAndTheFieldAsksForAName() =
        runComposeUiTest {
            showNotes(notes = emptyList())

            waitFor(hasText("Write your first note"))
            onNode(hasTestTag("notes-folder-f1")).assertExists()
            onNode(hasText("Name your note"), useUnmergedTree = true).assertExists()
        }

    @Test
    fun withNoNotesViewOnlyIsToldThereAreNoneToSee() =
        runComposeUiTest {
            showNotes(permissions = NotesStates.viewer, notes = emptyList())

            waitFor(hasText("There are no notes to see yet."))
        }

    @Test
    fun offlineTheFieldSaysWhenNotesCanBeAdded() =
        runComposeUiTest {
            showNotes(offline = true)

            onNode(hasTestTag("note-row-n1")).assertExists()
            onNode(hasText("Add notes when you’re online"), useUnmergedTree = true).assertExists()
        }

    @Test
    fun manyNotesSplitByWhenTheyWereSavedWithCounts() =
        runComposeUiTest {
            showNotes(notes = NotesStates.manyNotes)

            onNode(hasText("Pinned") and hasText("7")).assertExists()
            onNode(hasText("2 more in Pinned")).assertExists()
            onNode(hasTestTag("notes-list")).performScrollToNode(hasText("This month"))
            onNode(hasTestTag("notes-list")).performScrollToNode(hasText("Earlier"))
        }

    @Test
    fun aWeekThatBeganLastMonthIsStillThisWeek() {
        val tuesday = NotesClockTime(Instant.parse("2026-12-01T12:00:00Z"), TimeZone.UTC)
        val notes =
            mapOf("monday" to "2026-11-30T08:00:00Z", "sunday" to "2026-11-29T08:00:00Z").map { (id, savedAt) ->
                NotesStates.summary(id, id, updatedAt = Instant.parse(savedAt))
            }

        val byAge = notesByAge(notes, tuesday).mapValues { (_, some) -> some.map { it.id } }

        assertEquals(mapOf(NoteAge.ThisWeek to listOf("monday"), NoteAge.Earlier to listOf("sunday")), byAge)
    }

    @Test
    fun deletingAFolderAsksFirstThenHandsOverItsNotice() =
        runComposeUiTest {
            showPlace(NotesPlace.Folder("f1"), NotesStates.notes.filter { it.folderId == "f1" })

            openOptions()
            tapButton("Delete the folder")
            waitFor(hasText("Delete the folder Home?"))
            assertEquals(emptyList(), repository.calls)

            tapButton("Delete the folder")

            waitForCalls("deleteFolder f1")
            waitUntil(timeoutMillis = 5_000) { events == listOf("${NotesNotice.FolderDeleted("Home")}") }
        }

    @Test
    fun anArchivedNoteHeldIsBroughtBackAndNoneIsAdded() =
        runComposeUiTest {
            showPlace(NotesPlace.Archive, listOf(NotesStates.summary("a1", "Ski trip", archived = true)))
            onNode(hasContentDescription("New note here")).assertDoesNotExist()

            holdRow("a1")
            onNode(hasTestTag("note-archive")).assertDoesNotExist()
            tapButton("Bring it back")

            waitForCalls("unarchiveNote a1")
        }

    @Test
    fun aNoteNoLongerSharedSaysSoInItsPlace() =
        runComposeUiTest {
            setContent {
                NotesHost(repository) { host ->
                    NoteScene(host, repository, NotesStates.noteState().copy(gone = NoteGone.NoLongerShared))
                }
            }

            waitFor(hasTestTag("note-gone"))
            onNode(hasText("No longer shared with you"), useUnmergedTree = true).assertExists()
            onNode(hasTestTag("note-view")).assertDoesNotExist()
        }

    @Test
    fun aNoteLoadedBeforeThatNoLongerLoadsIsNotAvailableRatherThanItsOldCopy() =
        runComposeUiTest {
            val notFound = ApiProblemException(ApiProblem(type = "/problems/not-found", title = "Not found", status = 404), Headers.Empty)
            val deletedSince = LoadState.Content(NotesStates.note(), NotesStates.LOADED_AT, staleError = notFound)
            setContent {
                NotesHost(repository) { host ->
                    NoteScene(host, repository, NotesStates.noteState().copy(note = deletedSince))
                }
            }

            waitFor(hasTestTag("note-gone"))
            onNode(hasTestTag("note-view")).assertDoesNotExist()
        }

    @Test
    fun theOpenNoteGoesWhenItsOwnerMakesItPrivate() =
        runComposeUiTest {
            val liveEvents = LiveEventStream()
            val tomeksNote = FakeNotesRepository(note = NotesStates.note(id = "n3", title = "Parent-teacher meeting", ownerId = "m2"))
            val model =
                NoteViewModel(
                    "n3",
                    tomeksNote,
                    NotesStates.membersRepository,
                    liveEvents,
                    flowOf(NotesStates.owner),
                    AppScope(),
                    CarriedNotices(),
                )
            setContent {
                val uiState by model.uiState.collectAsState()
                NotesHost(tomeksNote) { host ->
                    NoteScene(host, tomeksNote, uiState)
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
            onNode(hasText("No longer shared with you"), useUnmergedTree = true).assertExists()
        }
}
