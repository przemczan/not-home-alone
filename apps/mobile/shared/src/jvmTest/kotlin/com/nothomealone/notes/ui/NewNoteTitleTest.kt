package com.nothomealone.notes.ui

import androidx.compose.runtime.remember
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NewNoteRoute
import com.nothomealone.notes.NotesHost
import com.nothomealone.waitFor
import kotlin.test.Test

/** A new note opened with a title, as a line typed on Today. */
@OptIn(ExperimentalTestApi::class)
class NewNoteTitleTest {
    @Test
    fun theRoutesTitleShowsInTheEditorAsTyped() =
        runComposeUiTest {
            val repository = FakeNotesRepository()
            setContent {
                NotesHost(repository) { host ->
                    val viewModel = remember { NewNoteViewModel(NewNoteRoute(title = "Candles"), "Checklist", repository) }
                    NewNoteContent(draft = viewModel.draft, guard = host.guard, snackbar = host.snackbar, onBack = {})
                }
            }

            waitFor(hasTestTag("note-title") and hasText("Candles"))
            onNode(hasTestTag("new-note-save")).assertIsEnabled()
        }
}
