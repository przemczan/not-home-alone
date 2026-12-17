package com.nothomealone.notes.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesHost
import com.nothomealone.notes.NotesHostState
import com.nothomealone.notes.ui.checklist.DraftChecklist
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The open note and a new checklist (designs 8.3, 8.4 and 8.6) in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: a note with formatted text, saved; a note with
 * its checklist part ticked; the conflict sheet over the member's draft; and a new checklist's draft.
 */
@OptIn(ExperimentalTestApi::class)
class NoteEditorScreenshotTest {
    private class Scene(
        val repository: () -> FakeNotesRepository,
        val ready: String,
        val content: @Composable (NotesHostState, FakeNotesRepository) -> Unit,
    )

    /** Tomek saved version 4 while Anna's edit of version 3 waited. */
    private val theirs =
        formattedNote.copy(
            version = 4,
            updatedBy = "m2",
            text = "## Before we go\n\nPack **warm socks**.\n\n- Check the car tyres\n- Book the cabin",
        )

    private val scenes: Map<String, Scene> =
        mapOf(
            "8.3-note-editor" to
                Scene({ FakeNotesRepository(note = formattedNote) }, ready = "note-save-status") { host, repository ->
                    NoteScene(host, repository, formattedNote, editingState = NoteEditingState(saved = true))
                },
            "8.4-note-checklist" to
                Scene({ FakeNotesRepository(note = packingNote, checklist = packingItems) }, ready = "checklist-done") { host, repository ->
                    NoteScene(host, repository, packingNote, editingState = NoteEditingState(saved = true))
                },
            "8.6-note-conflict" to
                Scene({ FakeNotesRepository(note = theirs) }, ready = "conflict-discard-mine") { host, repository ->
                    NoteScene(
                        host,
                        repository,
                        theirs,
                        editingState =
                            NoteEditingState(
                                draft =
                                    NoteDraft(
                                        title = formattedNote.title,
                                        text = formattedNote.text,
                                        baseVersion = formattedNote.version,
                                    ),
                                conflict = true,
                            ),
                    )
                },
            "8.3-new-checklist" to
                Scene({ FakeNotesRepository() }, ready = "checklist-draft-add") { host, repository ->
                    val scope = rememberCoroutineScope()
                    val draft =
                        remember {
                            NewNoteDraft(
                                repository,
                                folderId = null,
                                checklistTitle = "Checklist",
                                scope = scope,
                                checklist = DraftChecklist(),
                            )
                        }
                    NewNoteContent(draft = draft, guard = host.guard, snackbar = host.snackbar, onBack = {})
                },
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        val systemTimeZone = java.util.TimeZone.getDefault()
        java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("UTC"))
        try {
            scenes.forEach { (key, scene) ->
                listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                    val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                    try {
                        runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                            val repository = scene.repository()
                            setContent {
                                NotesHost(repository, mode = mode) { host -> scene.content(host, repository) }
                            }
                            waitForIdle()
                            waitFor(hasTestTag(scene.ready))
                            waitForIdle()
                            // A sheet is a popup, a root of its own over the screen's: the last root shows both.
                            onAllNodes(isRoot()).onLast().captureRoboImage(path)
                        }
                    } catch (error: AssertionError) {
                        failures += "$path: ${error.message}"
                    } catch (error: Exception) {
                        fail("$path couldn't be rendered", error)
                    }
                }
            }
        } finally {
            java.util.TimeZone.setDefault(systemTimeZone)
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
