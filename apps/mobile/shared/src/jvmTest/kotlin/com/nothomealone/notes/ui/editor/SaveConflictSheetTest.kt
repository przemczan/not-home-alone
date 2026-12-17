package com.nothomealone.notes.ui.editor

import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.SystemBack
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesHost
import com.nothomealone.notes.ui.NoteDraft
import com.nothomealone.notes.ui.NoteEditingState
import com.nothomealone.notes.ui.NoteScene
import com.nothomealone.notes.ui.formattedNote
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** Design 8.6: the conflict sheet over the open note, which only its own buttons close. */
@OptIn(ExperimentalTestApi::class)
class SaveConflictSheetTest {
    /** Tomek saved version 4 while Anna's edit of version 3 waited. */
    private val theirs = formattedNote.copy(version = 4, updatedBy = "m2", title = "Ski trip (Tomek)")
    private val repository = FakeNotesRepository(note = theirs)
    private val back = SystemBack()
    private val chosen = mutableListOf<String>()
    private var screenBacks = 0

    private fun ComposeUiTest.showConflict() {
        setContent {
            back.Provide {
                NotesHost(repository) { host ->
                    // The note screen's own Back, as NoteScreen has it while changes wait.
                    NavigationEventHandler(
                        state = rememberNavigationEventState(NavigationEventInfo.None),
                        isBackEnabled = true,
                        onBackCompleted = { screenBacks++ },
                    )
                    NoteScene(
                        host = host,
                        repository = repository,
                        note = theirs,
                        editingState =
                            NoteEditingState(
                                draft = NoteDraft(title = "Ski trip", text = "Mine", baseVersion = 3),
                                conflict = true,
                            ),
                        onSaveMine = { chosen += "save mine" },
                        onKeepMine = { chosen += "keep mine" },
                        onDiscardMine = { chosen += "discard mine" },
                    )
                }
            }
        }
        waitFor(hasTestTag("save-conflict"))
        waitForIdle()
    }

    @Test
    fun itNamesWhoSavedAndShowsTheirVersion() =
        runComposeUiTest {
            showConflict()

            onNode(hasText("This note was saved while you were editing")).assertIsDisplayed()
            onNode(hasText("Saved by Tomek Nowak while you were editing"), useUnmergedTree = true).assertExists()
            onNode(hasText("Tomek Nowak's version"), useUnmergedTree = true).assertExists()
            onNode(hasText("Ski trip (Tomek)"), useUnmergedTree = true).assertExists()
        }

    @Test
    fun systemBackLeavesTheSheetShownAndTheNoteOpen() =
        runComposeUiTest {
            showConflict()

            runOnUiThread { back.press() }
            waitForIdle()

            onNode(hasTestTag("save-conflict")).assertExists()
            onNode(hasText("This note was saved while you were editing")).assertIsDisplayed()
            assertEquals(0, screenBacks)
            assertEquals(emptyList(), chosen)
        }

    @Test
    fun escapeLeavesTheSheetShown() =
        runComposeUiTest {
            showConflict()

            onNode(hasText("This note was saved while you were editing")).performKeyInput { pressKey(Key.Escape) }
            waitForIdle()

            onNode(hasText("This note was saved while you were editing")).assertIsDisplayed()
            assertEquals(emptyList(), chosen)
        }

    @Test
    fun eachButtonChoosesItsWayOut() =
        runComposeUiTest {
            showConflict()

            // The footer may run past the test window's bottom: each is tapped through its click action.
            listOf("conflict-save-mine", "conflict-keep-mine", "conflict-discard-mine").forEach { tag ->
                onNode(hasTestTag(tag)).performSemanticsAction(SemanticsActions.OnClick)
            }
            waitForIdle()

            assertEquals(listOf("save mine", "keep mine", "discard mine"), chosen)
        }
}
