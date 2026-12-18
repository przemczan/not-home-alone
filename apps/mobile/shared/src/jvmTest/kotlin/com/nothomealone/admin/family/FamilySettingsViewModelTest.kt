package com.nothomealone.admin.family

import app.cash.turbine.test
import com.nothomealone.admin.SettingsStates
import com.nothomealone.admin.data.AdminProblemTypes
import com.nothomealone.admin.data.FAMILY_NAME_MAX_LENGTH
import com.nothomealone.admin.data.FamilySettings
import com.nothomealone.admin.members.FakeAdminRepository
import com.nothomealone.admin.members.MembersStates
import com.nothomealone.data.cache.LoadState
import com.nothomealone.shell.confirm.RecentSignInResult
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
import kotlin.test.assertFalse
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
        val model = FamilySettingsViewModel(repository)
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    @Test
    fun theFieldsShowTheSavedSettingsAndSaveWaitsForAChange() =
        runTest {
            val model = model(FakeAdminRepository())

            val state = model.uiState.value
            assertEquals("The Nowaks", state.name)
            assertEquals("Europe/Warsaw", state.timeZone)
            assertFalse(state.canSave)

            model.onNameChange("The Nowaks ")
            assertFalse(model.uiState.value.canSave)
            model.onTimeZoneChosen("Europe/London")
            assertTrue(model.uiState.value.canSave)
        }

    @Test
    fun savedTheSettingsAreTheNewOnesAndASnackbarSaysSo() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.notices.test {
                model.onNameChange("  Nowakowie ")
                model.onTimeZoneChosen("Europe/London")
                model.onSave()

                assertEquals(FamilySettingsNotice.Saved, awaitItem())
            }
            assertEquals(listOf("family ${FamilySettings("Nowakowie", "Europe/London")}"), repository.calls)
            val state = model.uiState.value
            assertEquals("Nowakowie", state.name)
            assertEquals("Europe/London", state.timeZone)
            assertFalse(state.changed)
            assertFalse(state.saving)
        }

    @Test
    fun anEmptyNameSavesNone() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.onNameChange("   ")
            model.onSave()

            assertEquals(listOf("family ${FamilySettings(null, "Europe/Warsaw")}"), repository.calls)
        }

    @Test
    fun aSignInNotConfirmedKeepsTheEdits() =
        runTest {
            val repository = FakeAdminRepository().apply { outcome = RecentSignInResult.Cancelled }
            val model = model(repository)

            model.notices.test {
                model.onNameChange("Nowakowie")
                model.onSave()

                expectNoEvents()
            }
            val state = model.uiState.value
            assertEquals("Nowakowie", state.name)
            assertTrue(state.canSave)
            assertEquals(SettingsStates.nowaks, (repository.familyState.value as LoadState.Content).data)
        }

    @Test
    fun aNameTooLongSaysSoAndIsNotSaved() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.onNameChange("N".repeat(FAMILY_NAME_MAX_LENGTH))
            assertFalse(model.uiState.value.nameTooLong)
            model.onNameChange("N".repeat(FAMILY_NAME_MAX_LENGTH + 1))
            assertTrue(model.uiState.value.nameTooLong)
            model.onSave()

            assertEquals(emptyList(), repository.calls)
        }

    @Test
    fun aRefusalSaysWhy() =
        runTest {
            val repository = FakeAdminRepository().apply { failure = MembersStates.problem(AdminProblemTypes.FORBIDDEN) }
            val model = model(repository)

            model.notices.test {
                model.onNameChange("Nowakowie")
                model.onSave()

                assertEquals(FamilySettingsNotice.Forbidden, awaitItem())
            }
            assertEquals("Nowakowie", model.uiState.value.name)
            assertFalse(model.uiState.value.saving)
        }
}
