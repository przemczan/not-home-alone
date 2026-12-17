package com.nothomealone.notes.ui.history

import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesStates
import com.nothomealone.notes.data.NotesPermissions
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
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
class NoteHistoryViewModelTest {
    private val members =
        object : MembersRepository {
            override val members: Flow<LoadState<List<Member>>> = flowOf(LoadState.Content(NotesStates.members, NotesStates.LOADED_AT))
        }

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** Anna (`m1`, or [permissions]) on the history of her note `n1`. */
    private fun TestScope.model(
        repository: FakeNotesRepository,
        permissions: NotesPermissions = NotesStates.owner,
    ): NoteHistoryViewModel {
        val model = NoteHistoryViewModel("n1", repository, members, flowOf(permissions))
        // Keeps the state flow live, as the screen does.
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    @Test
    fun showsTheNoteItsVersionsAndWhoSavedThem() =
        runTest {
            val model = model(FakeNotesRepository(versions = NotesStates.versions))

            val state = model.uiState.value
            assertEquals(NotesStates.versions, (state.versions as LoadState.Content).data)
            assertEquals(NotesStates.members, state.members)
            assertEquals("v14", state.currentVersionId)
        }

    @Test
    fun restoreIsOfferedOnOlderVersionsOnlyToThoseWhoMay() =
        runTest {
            val owner = model(FakeNotesRepository(versions = NotesStates.versions)).uiState.value
            val viewer = model(FakeNotesRepository(versions = NotesStates.versions), NotesStates.viewer).uiState.value

            assertFalse(owner.mayRestore(NotesStates.versions[0]))
            assertTrue(owner.mayRestore(NotesStates.versions[2]))
            assertFalse(viewer.mayRestore(NotesStates.versions[2]))
        }

    @Test
    fun restoreCallsTheRepositoryAndReportsBack() =
        runTest {
            val repository = FakeNotesRepository(versions = NotesStates.versions)
            val model = model(repository)
            var restored = 0

            model.restore("v12") { restored++ }

            assertEquals(listOf("restoreNoteVersion n1 v12"), repository.calls)
            assertEquals(1, restored)
            assertFalse(model.uiState.value.restoring)
        }

    @Test
    fun aFailedRestoreIsReportedAndStaysHere() =
        runTest {
            val repository = FakeNotesRepository(versions = NotesStates.versions)
            val refused = IllegalStateException("refused")
            repository.failure = refused
            val model = model(repository)
            var restored = 0

            model.restore("v12") { restored++ }

            assertSame(refused, model.failures.first())
            assertEquals(0, restored)
            assertFalse(model.uiState.value.restoring)
        }

    @Test
    fun theSheetLoadsTheVersionFromTheRepository() =
        runTest {
            val repository = FakeNotesRepository(versions = NotesStates.versions)
            repository.versionState.value = LoadState.Content(NotesStates.noteVersion(), NotesStates.LOADED_AT)
            val model = model(repository)

            assertEquals(NotesStates.noteVersion(), (model.version("v12").first() as LoadState.Content).data)
        }
}
