package com.nothomealone.notes

import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.madethrough.MadeThrough
import com.nothomealone.madethrough.ThroughConnection
import com.nothomealone.notes.data.NoteColour
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.notes.data.NotesPlace
import com.nothomealone.notes.ui.NotesContent
import com.nothomealone.notes.ui.NotesListActions
import com.nothomealone.notes.ui.NotesListUiState
import com.nothomealone.notes.ui.NotesPlaceContent
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The notes, a folder and the archive, with little and a lot in them, their options and states, in light and dark, on a
 * 360 × 780 dp phone, as `screenshots/screens/<design number>-<name>-<light|dark>.png`: their Content with a fixed state.
 */
@OptIn(ExperimentalTestApi::class)
class NotesScreenshotTest {
    private class Scene(
        val content: @Composable (NotesHostState) -> Unit,
        val offline: Boolean = false,
        val fontScale: Float = 1f,
        val act: ComposeUiTest.() -> Unit = {},
    )

    private fun notes(uiState: NotesListUiState): @Composable (NotesHostState) -> Unit =
        { host -> NotesContent(uiState, host.optionsOf(uiState), notesTime, NotesListActions()) }

    private fun place(
        place: NotesPlace,
        uiState: NotesListUiState,
    ): @Composable (NotesHostState) -> Unit =
        { host -> NotesPlaceContent(place, uiState, host.optionsOf(uiState), notesTime, NotesListActions()) }

    private fun empty(
        permissions: NotesPermissions,
        folders: List<NoteFolder> = emptyList(),
    ) = notes(NotesStates.listState(notes = emptyList(), permissions = permissions, folders = folders))

    private fun ComposeUiTest.openOptions(ready: String) {
        onNode(hasContentDescription("More options") and hasRole(Role.Button)).performClick()
        waitFor(hasText(ready))
    }

    // Home holds the codes, the boiler's manual and the bins' days.
    private val home =
        listOf(
            NotesStates.notes[0],
            NotesStates.summary("h2", "Boiler", preview = "Service in **March**; the manual is in the hall drawer.", folderId = "f1"),
            NotesStates.summary(
                "h3",
                "Bins",
                preview = "- [x] Paper on Tuesday\n- [ ] Glass every other Friday",
                folderId = "f1",
                ownerId = "m2",
                colour = NoteColour.Blue,
                checklistCount = 4,
                checklistTickedCount = 1,
            ),
        )

    private val assisted =
        listOf(
            NotesStates
                .summary("s1", "Holiday packing for the mountains", preview = "Passports, chargers", shared = false)
                .copy(madeThrough = MadeThrough(changed = ThroughConnection("c1", "Claude", "m1"))),
            NotesStates
                .summary("s2", "Meter readings", preview = "Water 412")
                .copy(madeThrough = MadeThrough(added = ThroughConnection("c2", "Home Assistant", null))),
        )

    private val archived =
        listOf(
            NotesStates.summary("a1", "School trip", preview = "The bus leaves the school at 08:15", archived = true),
            NotesStates.summary("a2", "Jan’s room", archived = true, checklistCount = 3, checklistTickedCount = 3),
        )

    private val scenes: Map<String, Scene> =
        mapOf(
            "8.1-notes" to Scene(notes(NotesStates.listState())),
            "8.1-notes-many" to Scene(notes(NotesStates.listState(notes = NotesStates.manyNotes))),
            "8.1-notes-large-text" to Scene(notes(NotesStates.listState()), fontScale = 2f),
            "8.1-notes-made-through" to
                Scene(notes(NotesStates.listState(notes = assisted, folders = emptyList()).copy(members = NotesStates.members))),
            "8.1-notes-options" to Scene(notes(NotesStates.listState())) { openOptions("New checklist") },
            "8.1-notes-find" to
                Scene(notes(NotesStates.listState())) {
                    onNode(hasSetTextAction()).performTextInput("alarm")
                    waitFor(hasTestTag("notes-add-typed"))
                },
            "8.1-notes-offline" to Scene(notes(NotesStates.listState()), offline = true),
            "8.1-notes-load-failed" to
                Scene(notes(NotesListUiState(notes = LoadState.Error(IllegalStateException()), permissions = NotesStates.owner))),
            "8.2-folder" to Scene(place(NotesPlace.Folder("f1"), NotesStates.listState(notes = home))),
            "8.2-folder-options" to
                Scene(place(NotesPlace.Folder("f1"), NotesStates.listState(notes = home))) { openOptions("Rename and colour") },
            "8.2-folder-form" to
                Scene(place(NotesPlace.Folder("f1"), NotesStates.listState(notes = home))) {
                    openOptions("Rename and colour")
                    onNode(hasTestTag("folder-change")).performClick()
                    waitFor(hasTestTag("folder-form-name"))
                },
            "8.2-archive" to Scene(place(NotesPlace.Archive, NotesStates.listState(notes = archived))),
            "11.5-notes-empty" to Scene(empty(NotesStates.owner)),
            "11.5-notes-empty-view-only" to Scene(empty(NotesStates.viewer, NotesStates.folders)),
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
                            setContent {
                                WithFontScale(scene.fontScale) {
                                    NotesHost(FakeNotesRepository(), mode = mode, offline = scene.offline) { scene.content(it) }
                                }
                            }
                            waitForIdle()
                            scene.act(this)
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
