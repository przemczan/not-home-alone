package com.nothomealone.notes.ui

import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.FakeNotesRepository.Companion.MADE_NOTE_ID
import com.nothomealone.notes.NotesHost
import com.nothomealone.notes.NotesStates
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** A new note and a new checklist, before they are made. */
@OptIn(ExperimentalTestApi::class)
class NewNoteContentTest {
    private val repository = FakeNotesRepository()
    private val save = hasText("Save the note")

    private fun ComposeUiTest.showDraft(
        checklist: Boolean = false,
        title: String = "",
        offline: Boolean = false,
    ) {
        setContent {
            NotesHost(repository, offline = offline) { host ->
                val scope = rememberCoroutineScope()
                val draft =
                    remember {
                        NewNoteDraft(repository, null, "Checklist", scope, isChecklist = checklist, initialTitle = title)
                    }
                NewNoteContent(draft, NotesStates.folders, host.guard, host.snackbar)
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.tapLabelled(label: String) {
        waitFor(hasContentDescription(label))
        onNode(hasContentDescription(label)).performClick()
        waitForIdle()
    }

    private fun ComposeUiTest.tapText(text: String) {
        waitFor(hasText(text))
        onNode(hasText(text)).performClick()
        waitForIdle()
    }

    private fun ComposeUiTest.addItem(text: String) {
        onNode(hasText("Add an item")).performTextInput(text)
        tapLabelled("Add the item")
    }

    private fun ComposeUiTest.waitForCalls(vararg calls: String) = waitUntil(timeoutMillis = 5_000) { repository.calls == calls.toList() }

    @Test
    fun doneWritingMakesTheNote() =
        runComposeUiTest {
            showDraft(title = "Candles")
            waitFor(hasTestTag("note-title") and hasText("Candles"))

            onNode(hasTestTag("note-editor")).performTextInput("Two boxes")
            tapLabelled("Done writing")

            waitForCalls("createNote Candles|Two boxes|")
        }

    @Test
    fun theOptionsWaitUntilTheNoteIsSaved() =
        runComposeUiTest {
            showDraft()
            tapLabelled("More options")
            waitFor(save)
            onNode(save).assertIsNotEnabled()
            tapLabelled("Close")
            onNode(hasTestTag("note-title")).performTextReplacement("Candles")

            tapLabelled("More options")
            tapText("Pin")
            tapText("Folder")
            tapText(NotesStates.folders.first().name)
            tapText("Move the note")
            onNode(hasTestTag("new-note-share")).performClick()
            waitForIdle()
            onNode(save).assertIsEnabled().performClick()

            waitForCalls(
                "createNote Candles||",
                "pinNote $MADE_NOTE_ID",
                "shareNote $MADE_NOTE_ID",
                "fileNote $MADE_NOTE_ID ${NotesStates.folders.first().id}",
            )
        }

    @Test
    fun aChecklistTakesItemsFromTheDockAndBackSavesWhatIsTyped() =
        runComposeUiTest {
            showDraft(checklist = true)

            addItem("Sledge")
            addItem("Gloves")
            tapText("Gloves")
            tapText("Move up")
            tapLabelled("Close")
            onNode(hasText("Add an item")).performTextInput("Hand warmers")
            tapLabelled("Back")

            waitForCalls("createNote Checklist||0:Gloves,0:Sledge,0:Hand warmers")
        }

    @Test
    fun aDeletedItemComesBackWithUndo() =
        runComposeUiTest {
            showDraft(checklist = true)
            addItem("Sledge")

            tapText("Sledge")
            tapText("Delete the item")
            tapText("Undo")

            waitFor(hasTestTag("checklist-item-draft-item-1"))
        }

    @Test
    fun theChecklistToolAddsAChecklistUnderTheText() =
        runComposeUiTest {
            showDraft()
            onNode(hasTestTag("note-editor")).performTextInput("We leave on Friday")
            tapLabelled("Checklist")

            waitFor(hasTestTag("note-view"))
            onNode(isFocused()).performTextInput("Sledge")
            tapLabelled("Add the item")
            tapLabelled("Edit the note")
            tapLabelled("Done writing")

            waitForCalls("createNote Checklist|We leave on Friday|0:Sledge")
        }

    @Test
    fun offlineTheDockSaysWhyNothingCanBeWritten() =
        runComposeUiTest {
            showDraft(title = "Candles", offline = true)

            onNode(hasText("Add notes when you’re online"), useUnmergedTree = true).assertExists()
            onNode(hasTestTag("note-title")).assertIsNotEnabled()
            onNode(hasTestTag("note-editor")).assertIsNotEnabled()
        }
}
