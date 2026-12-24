package com.nothomealone.notes.ui.history

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesHost
import com.nothomealone.notes.NotesHostState
import com.nothomealone.notes.NotesStates
import com.nothomealone.notes.ui.NoteScene
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * A note's history over the note, and one version of it, in light and dark on a 360 × 780 dp phone, as
 * `screenshots/screens/<name>-<light|dark>.png`, at a fixed now, in UTC.
 */
@OptIn(ExperimentalTestApi::class)
class NoteHistoryScreenshotTest {
    private class Scene(
        val ready: String,
        val content: @Composable (NotesHostState, FakeNotesRepository) -> Unit,
    )

    private val scenes: Map<String, Scene> =
        mapOf(
            "8.5-note-history" to
                Scene(ready = "note-version-v13") { host, repository ->
                    NoteScene(host, repository, NotesStates.noteState(), mode = remember { historyOpen() })
                },
            "8.5-note-history-version" to
                Scene(ready = "note-version-text") { host, _ -> VersionScene(host, versionState()) },
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        val repository = FakeNotesRepository(versions = historyVersions)
                        setContent {
                            NotesHost(repository, mode = mode) { host -> scene.content(host, repository) }
                        }
                        waitFor(hasTestTag(scene.ready))
                        waitForIdle()
                        onAllNodes(isRoot()).onLast().captureRoboImage(path)
                    }
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
