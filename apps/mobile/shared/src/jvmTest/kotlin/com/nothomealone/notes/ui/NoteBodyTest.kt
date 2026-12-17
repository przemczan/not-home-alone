package com.nothomealone.notes.ui

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesHost
import com.nothomealone.notes.NotesStates
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** The open note's body (design 8.3): the Saved by banner, view only and offline, under the note's top bar. */
@OptIn(ExperimentalTestApi::class)
class NoteBodyTest {
    private val repository = FakeNotesRepository(note = formattedNote)
    private var dismissed = 0

    private fun ComposeUiTest.showNote(
        editingState: NoteEditingState = NoteEditingState(),
        permissions: NotesPermissions = NotesStates.owner,
        offline: Boolean = false,
    ) {
        setContent {
            NotesHost(repository) { host ->
                NoteScene(
                    host = host,
                    repository = repository,
                    note = formattedNote,
                    editingState = editingState,
                    permissions = permissions,
                    guard = if (offline) rememberOfflineNotesGuard(host) else host.guard,
                    onDismissBanner = { dismissed++ },
                )
            }
        }
        waitForIdle()
    }

    @Test
    fun theSavedByBannerNamesWhoSavedWithNoChangesWaiting() =
        runComposeUiTest {
            showNote(NoteEditingState(othersSave = OthersSave(savedBy = "m2", version = formattedNote.version)))

            onNode(hasTestTag("saved-by-banner")).assertExists()
            onNode(hasText("Saved by Tomek Nowak"), useUnmergedTree = true).assertExists()
            onNode(hasText("saving them will ask which to keep", substring = true), useUnmergedTree = true).assertDoesNotExist()

            onNode(hasContentDescription("Dismiss")).performClick()
            assertEquals(1, dismissed)
        }

    @Test
    fun theSavedByBannerWarnsWhileChangesWait() =
        runComposeUiTest {
            val draft = NoteDraft(title = "Ski trip", text = "Mine", baseVersion = formattedNote.version - 1)
            showNote(NoteEditingState(draft = draft, othersSave = OthersSave(savedBy = "m2", version = formattedNote.version)))

            onNode(hasTestTag("saved-by-banner")).assertExists()
            onNode(
                hasText("Tomek Nowak saved this note. Your changes aren't saved yet: saving them will ask which to keep."),
                useUnmergedTree = true,
            ).assertExists()
            onNode(hasText("Saved by Tomek Nowak"), useUnmergedTree = true).assertDoesNotExist()
        }

    @Test
    fun theSavedByBannerGoesOnceTheNoteMovesPastThatSave() =
        runComposeUiTest {
            showNote(NoteEditingState(othersSave = OthersSave(savedBy = "m2", version = formattedNote.version - 1)))

            onNode(hasTestTag("saved-by-banner")).assertDoesNotExist()
        }

    @Test
    fun anEditableNoteShowsTheToolbarWhileTheTextIsEdited() =
        runComposeUiTest {
            showNote()

            onNode(hasTestTag("note-title")).assertIsEnabled()
            onNode(hasTestTag("format-toolbar")).assertDoesNotExist()
            onNode(hasTestTag("note-editor")).performClick()
            waitFor(hasTestTag("format-toolbar"))
        }

    @Test
    fun viewOnlyShowsTheNoteWithNoFieldsAndNoToolbar() =
        runComposeUiTest {
            showNote(permissions = NotesStates.viewer)

            onNode(hasTestTag("note-view")).assertExists()
            onNode(hasText("Ski trip"), useUnmergedTree = true).assertExists()
            onNode(hasTestTag("note-title")).assertDoesNotExist()
            onNode(hasTestTag("note-editor")).assertDoesNotExist()
            onNode(hasTestTag("note-view")).performClick()
            waitForIdle()
            onNode(hasTestTag("format-toolbar")).assertDoesNotExist()
        }

    @Test
    fun offlineTheFieldsAreOffAndATapSaysWhy() =
        runComposeUiTest {
            showNote(offline = true)

            onNode(hasTestTag("note-title")).assertIsNotEnabled()
            onNode(hasTestTag("note-editor")).assertIsNotEnabled()
            onNode(hasTestTag("note-offline-cover")).performClick()

            waitFor(hasText("You're offline. Notes can be edited when you're back online."))
            onNode(hasTestTag("format-toolbar")).assertDoesNotExist()
        }
}
