package com.nothomealone.notes

import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.notes.data.NoteColour
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.notes.data.NotesPlace
import com.nothomealone.notes.ui.NotesContent
import com.nothomealone.notes.ui.NotesListActions
import com.nothomealone.notes.ui.NotesListUiState
import com.nothomealone.notes.ui.NotesPlaceContent
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The notes (design 8.1, 8.2, 8.7 with and without Send to chat, and their empty state 11.5) in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: their Content with a fixed state, at a fixed
 * now, in UTC.
 */
@OptIn(ExperimentalTestApi::class)
class NotesScreenshotTest {
    private class Scene(
        val content: @Composable (NotesHostState) -> Unit,
        /** The phone's height in dp, taller for a sheet whose last rows would sit below the fold. */
        val height: Int = HEIGHT,
        val act: ComposeUiTest.() -> Unit = {},
    )

    private fun notes(uiState: NotesListUiState): @Composable (NotesHostState) -> Unit =
        { host ->
            NotesContent(
                uiState = uiState,
                changes = host.changes,
                guard = host.guard,
                snackbar = host.snackbar,
                navigator = host.navigator,
                itemActionRouter = host.itemActionRouter,
                now = NotesStates.NOW,
                actions = NotesListActions(),
            )
        }

    private fun empty(permissions: NotesPermissions) = notes(NotesStates.listState(notes = emptyList(), permissions = permissions))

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

    private val scenes: Map<String, Scene> =
        mapOf(
            "8.1-notes" to Scene(notes(NotesStates.listState())),
            "8.2-folder-menu" to
                Scene(
                    content = { host ->
                        NotesPlaceContent(
                            place = NotesPlace.Folder("f1"),
                            uiState = NotesStates.listState(notes = home),
                            changes = host.changes,
                            guard = host.guard,
                            snackbar = host.snackbar,
                            navigator = host.navigator,
                            itemActionRouter = host.itemActionRouter,
                            now = NotesStates.NOW,
                            actions = NotesListActions(),
                        )
                    },
                ) {
                    onNode(hasContentDescription("More options") and hasRole(Role.Button)).performClick()
                    waitFor(hasTestTag("folder-action-delete"))
                },
            "8.7-note-actions" to
                Scene(notes(NotesStates.listState())) {
                    onNode(hasTestTag("note-card-n2")).performTouchInput { longClick() }
                    waitFor(hasTestTag("note-action-delete"))
                },
            // A shared note: chat offers Send to chat on it, after Copy link, on a phone tall enough to show it.
            "8.7-note-actions-send-to-chat" to
                Scene(notes(NotesStates.listState()), height = 1100) {
                    onNode(hasTestTag("note-card-n1")).performTouchInput { longClick() }
                    waitFor(hasTestTag("note-action-item-action"))
                },
            "11.5-notes-empty" to Scene(empty(NotesStates.owner)),
            "11.5-notes-empty-view-only" to Scene(empty(NotesStates.viewer)),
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
                        runDesktopComposeUiTest(width = WIDTH, height = scene.height) {
                            setContent { NotesHost(FakeNotesRepository(), mode = mode) { scene.content(it) } }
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
