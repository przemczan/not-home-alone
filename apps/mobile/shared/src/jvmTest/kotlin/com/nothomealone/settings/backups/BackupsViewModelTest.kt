package com.nothomealone.settings.backups

import app.cash.turbine.test
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import java.io.IOException
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class BackupsViewModelTest {
    private val network = JvmNetworkMonitor()

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** The ViewModel with its state collected, as the screen does. */
    private fun TestScope.model(repository: FakeBackupsRepository): BackupsViewModel {
        val model = BackupsViewModel(repository, OfflineState(network))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    @Test
    fun itShowsTheStatusTheRepositoryLoadsAndWhetherThePhoneIsOffline() =
        runTest {
            val repository = FakeBackupsRepository()
            val model = model(repository)

            assertEquals(BackupsStates.content(BackupsStates.healthy), model.uiState.value.status)
            assertEquals(false, model.uiState.value.backingUp)
            assertNull(model.uiState.value.backUpNowError)

            repository.statusState.value = LoadState.Error(IOException("offline"))

            assertIs<LoadState.Error>(model.uiState.value.status)

            network.network.value = null
            assertTrue(model.uiState.value.offline)
        }

    @Test
    fun refreshLoadsAgain() =
        runTest {
            val repository = FakeBackupsRepository()
            val model = model(repository)

            model.refresh()

            assertEquals(listOf("refresh"), repository.calls)
        }

    @Test
    fun backUpNowShowsBackingUpThenTheNewStatusAndSaysSnapshotTaken() =
        runTest {
            val taken = BackupsStates.healthy.copy(nextRunAt = null)
            val repository = FakeBackupsRepository().apply { backUpAnswer = taken }
            val gate = CompletableDeferred<Unit>()
            repository.backUpGate = gate
            val model = model(repository)

            model.notices.test {
                model.backUpNow()
                assertTrue(model.uiState.value.backingUp)

                // A second tap while it runs takes no second snapshot.
                model.backUpNow()
                gate.complete(Unit)

                assertEquals(BackupsNotice.SnapshotTaken, awaitItem())
            }
            assertEquals(listOf("back up now"), repository.calls)
            assertEquals(false, model.uiState.value.backingUp)
            assertEquals(BackupsStates.content(taken), model.uiState.value.status)
            assertNull(model.uiState.value.backUpNowError)
        }

    @Test
    fun aBackupAlreadyRunningSaysSo() =
        runTest {
            val repository = FakeBackupsRepository().apply { backUpFailure = BackupsStates.problem(BackupProblems.BUSY) }
            val model = model(repository)

            model.notices.test {
                model.backUpNow()
                expectNoEvents()
            }

            assertEquals(BackUpNowError.Busy, model.uiState.value.backUpNowError)
            assertEquals(false, model.uiState.value.backingUp)
        }

    @Test
    fun aFailedSnapshotSaysSoUntilTheNextTry() =
        runTest {
            val repository = FakeBackupsRepository().apply { backUpFailure = BackupsStates.problem(BackupProblems.FAILED) }
            val model = model(repository)

            model.backUpNow()
            assertEquals(BackUpNowError.Failed, model.uiState.value.backUpNowError)

            repository.backUpFailure = null
            model.backUpNow()
            assertNull(model.uiState.value.backUpNowError)
        }

    @Test
    fun anyOtherFailureKeepsItsCause() =
        runTest {
            val offline = IOException("offline")
            val repository = FakeBackupsRepository().apply { backUpFailure = offline }
            val model = model(repository)

            model.backUpNow()

            assertEquals(BackUpNowError.Other(offline), model.uiState.value.backUpNowError)
        }
}
