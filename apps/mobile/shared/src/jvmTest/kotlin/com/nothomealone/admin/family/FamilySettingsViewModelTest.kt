package com.nothomealone.admin.family

import app.cash.turbine.test
import com.nothomealone.admin.SettingsStates
import com.nothomealone.admin.data.AdminProblemTypes
import com.nothomealone.admin.data.FamilySettings
import com.nothomealone.admin.data.ModuleSwitch
import com.nothomealone.admin.members.FakeAdminRepository
import com.nothomealone.admin.members.MembersStates
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.states.OfflineState
import io.ktor.http.Headers
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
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
class FamilySettingsViewModelTest {
    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** The ViewModel with its state collected, as the screen does. */
    private fun TestScope.model(repository: FakeAdminRepository): FamilySettingsViewModel {
        val model = FamilySettingsViewModel(repository, OfflineState(JvmNetworkMonitor()))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    private fun FakeAdminRepository.module(key: String): ModuleSwitch =
        (modulesState.value as LoadState.Content).data.first { it.key == key }

    @Test
    fun theNameAndTheTimeZoneSaveOneAtATime() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.notices.test {
                model.onSaveName("  Nowakowie ")
                assertEquals(FamilyNotice.NameSaved, awaitItem())
                model.onTimeZoneChosen("Europe/London")
                assertEquals(FamilyNotice.TimeZoneSaved, awaitItem())
                // An empty name saves none.
                model.onSaveName("   ")
                assertEquals(FamilyNotice.NameSaved, awaitItem())
            }

            assertEquals(
                listOf(
                    "family ${FamilySettings("Nowakowie", "Europe/Warsaw")}",
                    "family ${FamilySettings("Nowakowie", "Europe/London")}",
                    "family ${FamilySettings(null, "Europe/London")}",
                ),
                repository.calls,
            )
            assertEquals(false, model.uiState.value.saving)
        }

    @Test
    fun aTimeZonePickedWhileTheNameSavesIsSavedAfterIt() =
        runTest {
            val repository = FakeAdminRepository().apply { savingFamily = CompletableDeferred() }
            val model = model(repository)

            model.onSaveName("Nowakowie")
            model.onTimeZoneChosen("Europe/London")
            repository.savingFamily?.complete(Unit)
            advanceUntilIdle()

            assertEquals(
                listOf(
                    "family ${FamilySettings("Nowakowie", "Europe/Warsaw")}",
                    "family ${FamilySettings("Nowakowie", "Europe/London")}",
                ),
                repository.calls,
            )
        }

    @Test
    fun aSignInNotConfirmedLeavesEverythingAsItWas() =
        runTest {
            val repository = FakeAdminRepository().apply { outcome = RecentSignInResult.Cancelled }
            val model = model(repository)

            model.notices.test {
                model.onSaveName("Nowakowie")
                model.onSwitch(SettingsStates.notes, on = false)
                expectNoEvents()
            }

            assertEquals(SettingsStates.family(), model.uiState.value)
        }

    @Test
    fun aRefusalSaysWhy() =
        runTest {
            val repository = FakeAdminRepository().apply { failure = MembersStates.problem(AdminProblemTypes.FORBIDDEN) }
            val model = model(repository)

            model.notices.test {
                model.onSaveName("Nowakowie")
                assertEquals(FamilyNotice.SettingsForbidden, awaitItem())
                model.onSwitch(SettingsStates.notes, on = false)
                assertEquals(FamilyNotice.ModulesForbidden, awaitItem())

                repository.failure = MembersStates.problem(AdminProblemTypes.VALIDATION_FAILED)
                model.onTimeZoneChosen("Mars/Olympus")
                assertEquals(FamilyNotice.Invalid, awaitItem())

                // The server has it otherwise than the list, as before a live event catches up.
                repository.failure =
                    ApiProblemException(
                        ApiProblem(AdminProblemTypes.MODULE_REQUIRES_MODULE, title = "Requires", status = 409, reasons = listOf("tasks")),
                        Headers.Empty,
                    )
                model.onSwitch(SettingsStates.notes, on = false)
                assertEquals(FamilyNotice.RequiresOff(listOf("tasks")), awaitItem())
            }
            assertEquals(SettingsStates.family(), model.uiState.value)
        }

    @Test
    fun aModuleNobodyNeedsSwitchesAtOnce() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.onSwitch(SettingsStates.notes, on = false)

            assertEquals(listOf("switch notes off"), repository.calls)
            assertEquals(false, repository.module("notes").on)
            assertNull(model.uiState.value.pending)
        }

    @Test
    fun switchingOffAModuleOthersNeedAsksFirst() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.onSwitch(SettingsStates.tasks, on = false)
            assertEquals(SwitchingOff(SettingsStates.tasks, listOf(SettingsStates.rewards)), model.uiState.value.confirmingOff)
            model.onSwitchOffDismissed()
            assertNull(model.uiState.value.confirmingOff)
            assertEquals(emptyList(), repository.calls)

            model.onSwitch(SettingsStates.tasks, on = false)
            model.onSwitchOffConfirmed()

            assertEquals(listOf("switch tasks off"), repository.calls)
            assertNull(model.uiState.value.confirmingOff)
            assertEquals(listOf(false, false), listOf("tasks", "rewards").map { repository.module(it).on })
        }

    @Test
    fun aModuleWhoseRequiredModuleIsOffSaysWhatToSwitchOnFirst() =
        runTest {
            val repository = FakeAdminRepository(modules = SettingsStates.tasksOff)
            val model = model(repository)

            model.notices.test {
                model.onSwitch(repository.module("rewards"), on = true)
                assertEquals(FamilyNotice.RequiresOff(listOf("tasks")), awaitItem())
            }
            assertEquals(emptyList(), repository.calls)

            model.onSwitch(repository.module("tasks"), on = true)

            assertEquals(listOf(true, false), listOf("tasks", "rewards").map { repository.module(it).on })
        }

    @Test
    fun withoutTheModulesThereIsNothingToShow() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)
            repository.modulesState.value = LoadState.Error(IOException("offline"))
            assertIs<LoadState.Error>(model.uiState.value.family)

            model.refresh()

            assertTrue("refresh modules" in repository.calls)
        }
}
