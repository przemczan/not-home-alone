package com.nothomealone.notes.ui.history

import androidx.compose.runtime.remember
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesHost
import com.nothomealone.notes.NotesStates
import com.nothomealone.notes.ui.NoteMode
import com.nothomealone.notes.ui.NotePanel
import com.nothomealone.notes.ui.NoteScene
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** The history in the open note's dock. */
@OptIn(ExperimentalTestApi::class)
class NoteHistoryPanelTest {
    private val repository = FakeNotesRepository(versions = historyVersions)
    private val opened = mutableListOf<String>()

    private fun ComposeUiTest.showHistory() {
        setContent {
            NotesHost(repository) { host ->
                NoteScene(
                    host = host,
                    repository = repository,
                    uiState = NotesStates.noteState(),
                    mode = remember { historyOpen() },
                    onOpenVersion = { opened += it },
                )
            }
        }
        waitFor(hasText("The last 20 versions are kept"))
        waitForIdle()
    }

    @Test
    fun saysWhenEachVersionWasSavedAndByWhom() =
        runComposeUiTest {
            showHistory()

            listOf(
                "Yesterday, 09:15" to "You · as it is now",
                "Yesterday, 08:40" to "Tomek",
                "Sunday, 18:02" to "You · restored version 8",
                "8 December, 19:12" to "Tomek · the first version",
            ).forEach { (time, line) -> onNode(hasText(time) and hasText(line)).assertExists() }
        }

    @Test
    fun theNewestThatIsNotTheCurrentOneIsPickedUntilAnotherIs() =
        runComposeUiTest {
            showHistory()
            onNode(hasTestTag("note-version-v13")).assertIsSelected()

            onNode(hasTestTag("note-version-v11")).performScrollTo().performClick()
            onNode(hasTestTag("note-version-open")).performClick()
            waitForIdle()

            assertEquals(listOf("v11"), opened)
            onNode(hasTestTag("note-version-open")).assertDoesNotExist()
        }

    @Test
    fun theCrossGoesBackToTheOptions() =
        runComposeUiTest {
            showHistory()

            onNode(hasContentDescription("Close")).performClick()

            waitFor(hasTestTag("note-delete"))
        }

    @Test
    fun aHistoryThatCouldNotLoadIsTriedAgain() =
        runComposeUiTest {
            repository.versionsState.value = LoadState.Error(IllegalStateException())
            showHistory()

            onNode(hasText("Try again")).performClick()
            waitForIdle()

            assertEquals(listOf("refreshVersions n1"), repository.calls)
        }
}

/** Every kind of version: the current one, others', a restore and the note as first made. */
internal val historyVersions =
    NotesStates.versions + NotesStates.versionSummary("v1", number = 1, savedAt = "2026-12-08T19:12:00Z", savedBy = "m2")

internal fun historyOpen(): NoteMode =
    NoteMode().apply {
        panels.openOptions(NotesStates.note())
        panels.show(NotePanel.History)
    }
