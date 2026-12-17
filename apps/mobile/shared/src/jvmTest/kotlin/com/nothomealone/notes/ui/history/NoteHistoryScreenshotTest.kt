package com.nothomealone.notes.ui.history

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesHost
import com.nothomealone.notes.NotesStates
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * A note's version history (design 8.5) in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: the list, and version 12 open in its sheet,
 * at a fixed now, in UTC.
 */
@OptIn(ExperimentalTestApi::class)
class NoteHistoryScreenshotTest {
    private val scenes: Map<String, ComposeUiTest.() -> Unit> =
        mapOf(
            "8.5-note-history" to {},
            "8.5-note-history-version" to {
                onNode(hasTestTag("note-version-v12")).performClick()
                waitFor(hasTestTag("note-version-body"))
            },
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        val systemTimeZone = java.util.TimeZone.getDefault()
        java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("UTC"))
        try {
            scenes.forEach { (key, act) ->
                listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                    val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                    try {
                        runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                            val repository =
                                FakeNotesRepository(versions = NotesStates.versions).apply {
                                    versionState.value = LoadState.Content(NotesStates.noteVersion(), NotesStates.LOADED_AT)
                                }
                            setContent {
                                NotesHost(repository, mode = mode) { host ->
                                    NoteHistoryScreenContent(
                                        uiState = historyState(),
                                        version = { repository.version("n1", it) },
                                        guard = host.guard,
                                        snackbar = host.snackbar,
                                        now = NotesStates.NOW,
                                        actions = NoteHistoryActions(),
                                    )
                                }
                            }
                            waitForIdle()
                            act(this)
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
