package com.nothomealone.notes.ui.history

import com.nothomealone.data.cache.LoadState
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesStates
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.notes.ui.CarriedNotices
import com.nothomealone.notes.ui.NotesNotice
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertSame
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class NoteVersionViewModelTest {
    private val repository =
        FakeNotesRepository(versions = NotesStates.versions).apply {
            versionState.value = LoadState.Content(NotesStates.noteVersion(), NotesStates.LOADED_AT)
        }
    private val carriedNotices = CarriedNotices()

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun TestScope.model(
        versionId: String = "v12",
        permissions: NotesPermissions = NotesStates.owner,
    ): NoteVersionViewModel {
        val model =
            NoteVersionViewModel("n1", versionId, repository, NotesStates.membersRepository, flowOf(permissions), carriedNotices)
        // Keeps the state flow live, as the screen does.
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    @Test
    fun onlyAnOlderVersionIsRestoredByThoseWhoMay() =
        runTest {
            assertTrue(model().uiState.value.mayRestore)
            assertFalse(model(versionId = "v14").uiState.value.mayRestore)
            assertFalse(model(permissions = NotesStates.viewer).uiState.value.mayRestore)
        }

    @Test
    fun aRestoreIsSaidWhereItGoesBackToWithTheVersionBeforeItToUndo() =
        runTest {
            val model = model()
            var restored = 0

            model.restore("Monday, 21:05") { restored++ }

            assertEquals(listOf("refreshVersions n1", "restoreNoteVersion n1 v12"), repository.calls)
            assertEquals(1, restored)
            assertEquals(NotesNotice.Restored("n1", "Monday, 21:05", undoVersionId = "v14"), carriedNotices.taken { true }.first())
        }

    @Test
    fun aFailedRestoreStaysOnTheVersion() =
        runTest {
            val refused = IllegalStateException("refused")
            repository.failure = refused
            val model = model()
            var restored = 0

            model.restore("Monday, 21:05") { restored++ }

            assertSame(refused, model.failures.first())
            assertEquals(0, restored)
            assertFalse(model.uiState.value.restoring)
        }
}
