package com.nothomealone.notes.ui

import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.madethrough.MadeThrough
import com.nothomealone.madethrough.ThroughConnection
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesHost
import com.nothomealone.notes.NotesHostState
import com.nothomealone.notes.NotesStates
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The open note and a new one in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: a note to read, written in and with its
 * options open; a note with its checklist part ticked; the conflict panel over the member's draft; and a new note, its
 * options, and a new checklist.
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

    private val changedNote =
        packingNote.copy(madeThrough = MadeThrough(changed = ThroughConnection("c1", "Claude", "m1")))

    private val scenes: Map<String, Scene> =
        mapOf(
            "8.3-note" to
                Scene({ FakeNotesRepository(note = formattedNote) }, ready = "note-view") { host, repository ->
                    NoteScene(host, repository, NotesStates.noteState(formattedNote))
                },
            "8.3-note-editor" to
                Scene({ FakeNotesRepository(note = formattedNote) }, ready = "note-editor") { host, repository ->
                    NoteScene(host, repository, NotesStates.noteState(formattedNote), mode = remember { NoteMode(writing = true) })
                },
            "8.4-note-checklist" to
                Scene({ FakeNotesRepository(note = packingNote, checklist = packingItems) }, ready = "checklist-done") { host, repository ->
                    NoteScene(host, repository, NotesStates.noteState(packingNote))
                },
            "8.4-note-made-through" to
                Scene({ FakeNotesRepository(note = changedNote) }, ready = "note-view") { host, repository ->
                    NoteScene(host, repository, NotesStates.noteState(changedNote))
                },
            "8.7-note-options" to
                Scene({ FakeNotesRepository(note = formattedNote) }, ready = "note-delete") { host, repository ->
                    val mode = remember { NoteMode().apply { panels.openOptions(formattedNote) } }
                    NoteScene(host, repository, NotesStates.noteState(formattedNote), mode = mode)
                },
            "8.6-note-conflict" to
                Scene({ FakeNotesRepository(note = theirs) }, ready = "conflict-theirs") { host, repository ->
                    val draft = NoteDraft(formattedNote.title, formattedNote.text, baseVersion = formattedNote.version)
                    NoteScene(host, repository, NotesStates.noteState(theirs), NoteEditingState(draft = draft, conflict = true))
                },
            "8.3-new-note" to
                Scene({ FakeNotesRepository() }, ready = "note-editor") { host, repository -> NewNoteScene(host, repository) },
            "8.3-new-note-options" to
                Scene({ FakeNotesRepository() }, ready = "new-note-save") { host, repository ->
                    val mode = remember { NoteMode(writing = true).apply { panels.show(NotePanel.Options) } }
                    NewNoteScene(host, repository, mode = mode)
                },
            "8.3-new-checklist" to
                Scene({ FakeNotesRepository() }, ready = "checklist-item-draft-item-2") { host, repository ->
                    NewNoteScene(host, repository, items = listOf("Sledge", "Warm gloves"), typed = "Hand warmers")
                },
        )

    /** A new note, or a new checklist with [items] in it and another [typed]. */
    @Composable
    private fun NewNoteScene(
        host: NotesHostState,
        repository: FakeNotesRepository,
        items: List<String> = emptyList(),
        typed: String = "",
        mode: NoteMode = remember { NoteMode(writing = items.isEmpty()) },
    ) {
        val scope = rememberCoroutineScope()
        val draft =
            remember {
                NewNoteDraft(repository, null, "Checklist", scope, isChecklist = items.isNotEmpty()).apply {
                    items.forEach(checklist::add)
                    checklist.typed.setTextAndPlaceCursorAtEnd(typed)
                }
            }
        NewNoteContent(draft, NotesStates.folders, host.guard, host.snackbar, mode)
    }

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
