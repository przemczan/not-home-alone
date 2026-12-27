package com.nothomealone.notes.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.runComposeUiTest
import com.nothomealone.madethrough.MadeThrough
import com.nothomealone.madethrough.ThroughConnection
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesHost
import com.nothomealone.notes.NotesStates
import com.nothomealone.notes.data.ChecklistItem
import com.nothomealone.notes.data.Note
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Duration.Companion.hours

/** The open note: reading, writing, its checklist, its options and a save conflict. */
@OptIn(ExperimentalTestApi::class)
class NoteScreenContentTest {
    private val events = mutableListOf<String>()

    private fun ComposeUiTest.showNote(
        note: Note = formattedNote,
        items: List<ChecklistItem> = emptyList(),
        editingState: NoteEditingState = NoteEditingState(),
        permissions: NotesPermissions = NotesStates.owner,
        offline: Boolean = false,
    ): FakeNotesRepository {
        val shown = FakeNotesRepository(note = note, checklist = items)
        setContent {
            NotesHost(shown) { host ->
                NoteScene(
                    host = host,
                    repository = shown,
                    uiState = NotesStates.noteState(note, permissions),
                    editingState = editingState,
                    guard = if (offline) rememberOfflineNotesGuard(host) else host.guard,
                    actions =
                        NoteScreenActions(
                            onBack = { events += "back" },
                            onChange = { _, title, _ -> events += "change $title" },
                            onDoneWriting = { events += "done" },
                            onKeepBoth = { events += "keep both" },
                            onSaveMine = { events += "save mine" },
                            onDiscardMine = { events += "discard mine" },
                        ),
                    onDelete = { events += "delete" },
                )
            }
        }
        waitForIdle()
        return shown
    }

    private fun ComposeUiTest.tap(tag: String) {
        waitFor(hasTestTag(tag))
        waitForIdle()
        onNode(hasTestTag(tag)).performClick()
        waitForIdle()
    }

    private fun ComposeUiTest.tapLabelled(label: String) {
        waitFor(hasContentDescription(label))
        onNode(hasContentDescription(label)).performClick()
        waitForIdle()
    }

    private fun ComposeUiTest.waitForCalls(
        shown: FakeNotesRepository,
        vararg calls: String,
    ) = waitUntil(timeoutMillis = 5_000) { shown.calls == calls.toList() }

    @Test
    fun aNoteOpensToBeReadAndIsWrittenInOnceEdited() =
        runComposeUiTest {
            showNote()
            onNode(hasTestTag("note-view")).assertExists()
            onNode(hasTestTag("note-editor")).assertDoesNotExist()

            tap("note-edit")
            waitFor(hasTestTag("note-editor"))
            onNode(hasTestTag("note-title")).performTextReplacement("Ski week")
            waitForIdle()
            tapLabelled("Done writing")

            assertEquals(listOf("change Ski week", "done"), events)
            onNode(hasTestTag("note-editor")).assertDoesNotExist()
        }

    @Test
    fun backStopsWritingBeforeItLeavesTheNote() =
        runComposeUiTest {
            showNote()
            tap("note-edit")
            waitFor(hasTestTag("note-editor"))

            tapLabelled("Back")
            onNode(hasTestTag("note-view")).assertExists()
            tapLabelled("Back")

            assertEquals(listOf("done", "back"), events)
        }

    @Test
    fun theChecklistToolStartsAChecklist() =
        runComposeUiTest {
            val shown = showNote()
            tap("note-edit")
            tapLabelled("Checklist")

            waitFor(hasContentDescription("Edit the note"))
            onNode(isFocused()).performTextInput("Sledge")
            tapLabelled("Add the item")

            waitForCalls(shown, "addChecklistItem n1 Sledge 0 null")
        }

    @Test
    fun aCircleTicksAnItemAndItsPanelMovesIt() =
        runComposeUiTest {
            val shown = showNote(packingNote, packingItems)

            tap("checklist-tick-i2")
            waitForCalls(shown, "tickChecklistItem i2 true")
            tap("checklist-item-i1")
            waitFor(hasText("Move down"))
            waitForIdle()
            onNode(hasText("Move up")).assertDoesNotExist()
            onNode(hasText("Move down")).performClick()

            waitForCalls(shown, "tickChecklistItem i2 true", "moveChecklistItem i1 i2")
        }

    @Test
    fun aDeletedItemComesBackWithUndo() =
        runComposeUiTest {
            val shown = showNote(packingNote, packingItems)

            tap("checklist-item-i2")
            tap("checklist-item-delete")
            waitFor(hasText("Undo"))
            onNode(hasText("Undo")).performClick()

            waitForCalls(shown, "deleteChecklistItem i2", "addChecklistItem n1 Board games 0 i1")
        }

    @Test
    fun aNoteAddedThroughAnAssistantSaysSoUntilItIsSavedAndInItsOptionsForGood() =
        runComposeUiTest {
            val added = MadeThrough(added = ThroughConnection("c1", "Claude", "m1"))
            var note by mutableStateOf(packingNote.copy(madeThrough = added, createdAt = packingNote.updatedAt))
            val repository = FakeNotesRepository(note = note)
            setContent { NotesHost(repository) { host -> NoteScene(host, repository, NotesStates.noteState(note)) } }
            waitFor(hasText("Added by Anna through Claude, 09:30"))

            note = note.copy(updatedAt = note.updatedAt + 1.hours)

            waitFor(hasText("Anna, 10:30 · everyone sees it"))
            onNode(hasContentDescription("More options")).performClick()
            waitFor(hasText("Added by Anna through Claude"))
        }

    @Test
    fun viewOnlyMayPinButNotEdit() =
        runComposeUiTest {
            val shown = showNote(packingNote, packingItems, permissions = NotesStates.viewer)

            onNode(hasTestTag("note-edit")).assertDoesNotExist()
            onNode(hasTestTag("checklist-tick-i2")).assertIsNotEnabled()
            onNode(hasTestTag("checklist-item-i2")).performClick()
            waitForIdle()
            onNode(hasTestTag("checklist-item-delete")).assertDoesNotExist()
            assertEquals(emptyList(), shown.calls)

            onNode(hasText("Pin")).performClick()
            waitForCalls(shown, "pinNote n1")
        }

    @Test
    fun offlineTheDockSaysWhyTheNoteCannotBeEdited() =
        runComposeUiTest {
            showNote(offline = true)

            onNode(hasText("Edit when you're online"), useUnmergedTree = true).assertExists()
            onNode(hasTestTag("note-edit")).assertDoesNotExist()
        }

    @Test
    fun deletingAsksFirst() =
        runComposeUiTest {
            showNote()

            tapLabelled("More options")
            tap("note-delete")
            assertEquals(emptyList(), events)
            onNode(hasText("Delete Ski trip?")).assertIsDisplayed()
            onNode(hasText("Delete the note")).performClick()
            waitForIdle()

            assertEquals(listOf("delete"), events)
        }

    @Test
    fun anArchivedNoteIsOnlyBroughtBackOrDeleted() =
        runComposeUiTest {
            val shown = showNote(formattedNote.copy(archived = true))

            tapLabelled("More options")
            waitFor(hasTestTag("note-delete"))
            onNode(hasTestTag("note-copy-link")).assertDoesNotExist()
            tap("note-bring-back")

            waitForCalls(shown, "unarchiveNote n1")
        }

    @Test
    fun aConflictOffersItsThreeWaysOut() =
        runComposeUiTest {
            // Tomek saved version 4 while Anna's edit of version 3 waited.
            val theirs = formattedNote.copy(version = 4, updatedBy = "m2")
            val draft = NoteDraft(title = "Ski trip", text = "Mine", baseVersion = 3)
            showNote(theirs, editingState = NoteEditingState(draft = draft, conflict = true))

            waitFor(hasText("Tomek saved this note too"))
            listOf("Keep both", "Save mine over it", "Discard mine").forEach { onNode(hasText(it)).performClick() }
            waitForIdle()

            assertEquals(listOf("keep both", "save mine", "discard mine"), events)
        }
}
