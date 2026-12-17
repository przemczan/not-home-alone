package com.nothomealone.notes.ui

import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesHost
import com.nothomealone.notes.ui.checklist.DraftChecklist
import com.nothomealone.ui.components.hasRole
import com.nothomealone.waitFor
import kotlinx.coroutines.launch
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** A new checklist's draft (design 8.3), on the fake repository. */
@OptIn(ExperimentalTestApi::class)
class NewNoteContentTest {
    private val repository = FakeNotesRepository()
    private val checklist = DraftChecklist()
    private var left = false

    private fun ComposeUiTest.showNewChecklist() {
        setContent {
            NotesHost(repository) { host ->
                val scope = rememberCoroutineScope()
                val draft =
                    remember {
                        NewNoteDraft(
                            repository,
                            folderId = null,
                            checklistTitle = "Checklist",
                            scope = scope,
                            checklist = checklist,
                        )
                    }
                // As NewNoteScreen leaves: once the draft says it may.
                NewNoteContent(
                    draft = draft,
                    guard = host.guard,
                    snackbar = host.snackbar,
                    onBack = { scope.launch { if (draft.mayLeave()) left = true } },
                )
            }
        }
        waitUntil(timeoutMillis = 5_000) { checklist.items.size == 1 }
        waitForIdle()
    }

    @Test
    fun aChecklistDraftShowsChecklistAsItsTitleHintAndAFirstItem() =
        runComposeUiTest {
            showNewChecklist()

            onNode(hasTestTag("note-title")).assertExists()
            // The title's hint, not the checklist's own heading under it.
            onNode(hasText("Checklist") and hasAnyAncestor(hasTestTag("note-title")), useUnmergedTree = true).assertExists()
            waitFor(hasTestTag("checklist-item-${checklist.items[0].key}-input"))
        }

    @Test
    fun backWithNothingTypedMakesNoNote() =
        runComposeUiTest {
            showNewChecklist()

            onNode(hasContentDescription("Back") and hasRole(Role.Button)).performClick()
            waitUntil(timeoutMillis = 5_000) { left }

            assertTrue(left)
            assertEquals(emptyList(), repository.calls)
        }
}
