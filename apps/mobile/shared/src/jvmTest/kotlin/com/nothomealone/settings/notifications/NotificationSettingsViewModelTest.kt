package com.nothomealone.settings.notifications

import app.cash.turbine.test
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import io.ktor.http.Headers
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.LocalTime
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue
import kotlin.time.Instant

/** The settings in memory: a save answers them changed, as the server does, unless [failure] or a [gate] holds it. */
class FakeNotificationSettingsRepository(
    initial: NotificationSettings,
) : NotificationSettingsRepository {
    val state = MutableStateFlow<LoadState<NotificationSettings>>(LoadState.Content(initial, LOADED_AT))
    val typeSaves = mutableListOf<Triple<String, Boolean, Boolean>>()
    val quietHoursSaves = mutableListOf<QuietHours>()
    var failure: Exception? = null
    var gate: CompletableDeferred<Unit>? = null
    var refreshes = 0
    override val settings = state

    private val current: NotificationSettings get() = (state.value as LoadState.Content).data

    override suspend fun refresh() {
        refreshes++
    }

    override suspend fun setType(
        type: String,
        inApp: Boolean,
        push: Boolean,
    ) {
        gate?.await()
        failure?.let { throw it }
        typeSaves += Triple(type, inApp, push)
        val types = current.types.map { if (it.type == type) it.copy(inApp = inApp, push = push) else it }
        state.value = LoadState.Content(current.copy(types = types), LOADED_AT)
    }

    override suspend fun setQuietHours(quietHours: QuietHours) {
        gate?.await()
        failure?.let { throw it }
        quietHoursSaves += quietHours
        state.value = LoadState.Content(current.copy(quietHours = quietHours), LOADED_AT)
    }

    private companion object {
        val LOADED_AT: Instant = Instant.parse("2026-12-16T08:00:00Z")
    }
}

@OptIn(ExperimentalCoroutinesApi::class)
class NotificationSettingsViewModelTest {
    private val repository = FakeNotificationSettingsRepository(NotificationSettingsStates.anna)

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun TestScope.model(): NotificationSettingsViewModel {
        val model = NotificationSettingsViewModel(repository)
        // Keeps the state flow live, as the screen does.
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    private fun NotificationSettingsViewModel.type(type: String): NotificationTypeSetting =
        assertIs<LoadState.Content<NotificationSettings>>(uiState.value.settings).data.types.single { it.type == type }

    private fun problem(type: String) = ApiProblemException(ApiProblem(type = type, title = "Refused", status = 400), Headers.Empty)

    @Test
    fun aSwitchShowsAtOnceAndSaves() =
        runTest {
            val model = model()
            val gate = CompletableDeferred<Unit>()
            repository.gate = gate

            model.onPushChange(model.type("chat.room-message"), false)

            assertFalse(model.type("chat.room-message").push)
            assertTrue(model.type("chat.room-message").inApp)
            gate.complete(Unit)
            assertEquals(listOf(Triple("chat.room-message", true, false)), repository.typeSaves)
            assertFalse(model.type("chat.room-message").push)
        }

    @Test
    fun aSwitchGoesBackWhenItsSaveFailsAndSaysSo() =
        runTest {
            val model = model()
            val gate = CompletableDeferred<Unit>()
            repository.gate = gate
            repository.failure = IllegalStateException("offline")

            model.notices.test {
                model.onInAppChange(model.type("tasks.task-given"), false)
                assertFalse(model.type("tasks.task-given").inApp)

                gate.complete(Unit)

                assertEquals(NotificationSettingsNotice.TypeSaveFailed, awaitItem())
                assertTrue(model.type("tasks.task-given").inApp)
            }
            assertEquals(0, repository.refreshes)
        }

    @Test
    fun aTypeNoLongerReceivedLoadsTheSettingsAgain() =
        runTest {
            val model = model()
            repository.failure = problem("/problems/notification-type-not-found")

            model.notices.test {
                model.onPushChange(model.type("tasks.task-given"), false)
                assertEquals(NotificationSettingsNotice.TypeSaveFailed, awaitItem())
            }
            assertTrue(model.type("tasks.task-given").push)
            assertEquals(1, repository.refreshes)
        }

    @Test
    fun savingQuietHoursSaysSoForTheSheetToClose() =
        runTest {
            val model = model()
            val chosen = QuietHours(enabled = true, from = LocalTime(23, 0), to = LocalTime(6, 30))

            model.notices.test {
                model.onSaveQuietHours(chosen)
                assertEquals(NotificationSettingsNotice.QuietHoursSaved, awaitItem())
            }
            assertEquals(listOf(chosen), repository.quietHoursSaves)
            assertEquals(chosen, assertIs<LoadState.Content<NotificationSettings>>(model.uiState.value.settings).data.quietHours)
            assertFalse(model.uiState.value.savingQuietHours)
        }

    @Test
    fun theServerRefusingTheTimesShowsTheErrorAndKeepsTheSheet() =
        runTest {
            val model = model()
            repository.failure = problem("/problems/validation-failed")

            model.notices.test {
                model.onSaveQuietHours(QuietHours(enabled = true, from = LocalTime(22, 0), to = LocalTime(7, 0)))
                expectNoEvents()
            }
            assertTrue(model.uiState.value.quietHoursSameTimes)
            assertFalse(model.uiState.value.savingQuietHours)

            model.onQuietHoursChanged()
            assertFalse(model.uiState.value.quietHoursSameTimes)
        }

    @Test
    fun equalTimesShowTheErrorWithoutAskingTheServer() =
        runTest {
            val model = model()

            model.onSaveQuietHours(QuietHours(enabled = true, from = LocalTime(22, 0), to = LocalTime(22, 0)))

            assertTrue(model.uiState.value.quietHoursSameTimes)
            assertEquals(emptyList(), repository.quietHoursSaves)
        }

    @Test
    fun quietHoursThatCouldNotBeSavedSaySo() =
        runTest {
            val model = model()
            repository.failure = IllegalStateException("offline")

            model.notices.test {
                model.onSaveQuietHours(QuietHours(enabled = false, from = LocalTime(22, 0), to = LocalTime(7, 0)))
                assertEquals(NotificationSettingsNotice.QuietHoursSaveFailed, awaitItem())
            }
            assertFalse(model.uiState.value.quietHoursSameTimes)
        }

    @Test
    fun refreshingLoadsTheSettingsAgain() =
        runTest {
            val model = model()

            model.refresh()

            assertEquals(1, repository.refreshes)
        }
}
