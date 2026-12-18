package com.nothomealone.admin.modules

import app.cash.turbine.test
import com.nothomealone.admin.SettingsStates
import com.nothomealone.admin.data.AdminProblemTypes
import com.nothomealone.admin.data.ModuleSwitch
import com.nothomealone.admin.members.FakeAdminRepository
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.shell.confirm.RecentSignInResult
import io.ktor.http.Headers
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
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
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class ModulesSettingsViewModelTest {
    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** The ViewModel with its state collected, as the screen does. */
    private fun TestScope.model(repository: FakeAdminRepository): ModulesSettingsViewModel {
        val model = ModulesSettingsViewModel(repository)
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    private fun FakeAdminRepository.module(key: String): ModuleSwitch =
        (modulesState.value as LoadState.Content).data.first { it.key == key }

    @Test
    fun aModuleNobodyNeedsSwitchesAtOnce() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.onSwitch(SettingsStates.notes, on = false)

            assertEquals(listOf("switch notes off"), repository.calls)
            assertNull(model.uiState.value.confirmingOff)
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
            assertEquals(emptyList(), repository.calls)
        }

    @Test
    fun switchOffTurnsBothOff() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.onSwitch(SettingsStates.tasks, on = false)
            model.onSwitchOffConfirmed()

            assertEquals(listOf("switch tasks off"), repository.calls)
            assertNull(model.uiState.value.confirmingOff)
            assertEquals(false, repository.module("tasks").on)
            assertEquals(false, repository.module("rewards").on)
        }

    @Test
    fun cancelLeavesBothOn() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.onSwitch(SettingsStates.tasks, on = false)
            model.onSwitchOffDismissed()

            assertNull(model.uiState.value.confirmingOff)
            assertEquals(emptyList(), repository.calls)
            assertEquals(true, repository.module("tasks").on)
            assertEquals(true, repository.module("rewards").on)
        }

    @Test
    fun aModuleWhoseRequiredModuleIsOffSaysWhatToSwitchOnFirst() =
        runTest {
            val repository = FakeAdminRepository(modules = SettingsStates.tasksOff)
            val model = model(repository)

            model.notices.test {
                model.onSwitch(repository.module("rewards"), on = true)

                assertEquals(ModulesNotice.RequiresOff(listOf("tasks")), awaitItem())
            }
            assertEquals(emptyList(), repository.calls)
            assertEquals(false, repository.module("rewards").on)
        }

    @Test
    fun switchingTheRequiredModuleOnLeavesTheOtherOff() =
        runTest {
            val repository = FakeAdminRepository(modules = SettingsStates.tasksOff)
            val model = model(repository)

            model.onSwitch(repository.module("tasks"), on = true)

            assertEquals(listOf("switch tasks on"), repository.calls)
            assertEquals(true, repository.module("tasks").on)
            assertEquals(false, repository.module("rewards").on)
        }

    @Test
    fun aSignInNotConfirmedLeavesTheSwitchAsItWas() =
        runTest {
            val repository = FakeAdminRepository().apply { outcome = RecentSignInResult.Cancelled }
            val model = model(repository)

            model.onSwitch(SettingsStates.notes, on = false)

            assertEquals(true, repository.module("notes").on)
            assertTrue(model.uiState.value.shownOn(repository.module("notes")))
        }

    @Test
    fun theServerRefusingForARequiredModuleSaysWhichToSwitchOn() =
        runTest {
            val repository =
                FakeAdminRepository(modules = SettingsStates.tasksOff).apply {
                    failure =
                        ApiProblemException(
                            ApiProblem(
                                type = AdminProblemTypes.MODULE_REQUIRES_MODULE,
                                title = "Requires",
                                status = 409,
                                reasons = listOf("tasks"),
                            ),
                            Headers.Empty,
                        )
                }
            val model = model(repository)

            model.notices.test {
                // The server has it otherwise than the list, as before a live event catches up.
                model.onSwitch(SettingsStates.notes, on = false)

                assertEquals(ModulesNotice.RequiresOff(listOf("tasks")), awaitItem())
            }
        }
}
