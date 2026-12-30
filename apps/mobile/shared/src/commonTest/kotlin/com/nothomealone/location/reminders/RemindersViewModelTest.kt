package com.nothomealone.location.reminders

import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.FakeLocationRepository
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.ReminderGroup
import com.nothomealone.location.data.ReminderNotWorking
import com.nothomealone.location.data.ReminderPlace
import com.nothomealone.location.data.ReminderProblem
import com.nothomealone.location.phone.SendingWithoutSharing
import com.nothomealone.location.setup.FakePhoneSetup
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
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
import kotlin.test.assertIs

@OptIn(ExperimentalCoroutinesApi::class)
class RemindersViewModelTest {
    private val family = MutableStateFlow(ReminderFamily(meId = LocationStates.anna.id, canEdit = true, yourLocation = annasLocation()))
    private val loaded = family.value.copy(places = LocationStates.places, onMap = LocationStates.sharing)
    private val came = buyMilk.copy(id = "r2", group = ReminderGroup.Came)

    @BeforeTest
    fun setMain() = Dispatchers.setMain(UnconfinedTestDispatcher())

    @AfterTest
    fun reset() = Dispatchers.resetMain()

    @Test
    fun waitsForTheNamesUntilTheyCantLoad() =
        runTest {
            val model = screen(FakeRemindersRepository())
            assertEquals(LoadState.Loading, model.uiState.value.reminders)

            family.value = family.value.copy(failed = true)

            assertIs<LoadState.Content<*>>(model.uiState.value.reminders)
        }

    @Test
    fun clearsWhatCameAndPutsItBack() =
        runTest {
            val repository = FakeRemindersRepository(listOf(buyMilk, came))
            val model = screen(repository, loaded)

            model.onClear()
            val cleared = assertIs<RemindersNotice.Cleared>(model.notices.first())
            model.onRestore(cleared.reminderIds)

            assertEquals(listOf("delete r2", "restore r2"), repository.calls)
        }

    @Test
    fun switchingTheLocationOffSaysHowManyStopWorking() =
        runTest {
            val placeGone = ReminderNotWorking(ReminderProblem.PlaceDeleted, pausedUntil = null)
            val aboutOla = buyMilk.copy(id = "r3", memberId = LocationStates.ola.id)
            val noPlace = buyMilk.copy(id = "r4", place = ReminderPlace.Saved("p-gone"), notWorking = placeGone)
            val model = screen(FakeRemindersRepository(listOf(buyMilk, came, aboutOla, noPlace)), loaded)

            model.onUseOwnLocation(false)

            assertEquals(RemindersNotice.OwnLocationOff(stopping = 1), model.notices.first())
        }

    private fun TestScope.screen(
        repository: FakeRemindersRepository,
        family: ReminderFamily = this@RemindersViewModelTest.family.value,
    ): RemindersViewModel {
        this@RemindersViewModelTest.family.value = family
        val model =
            RemindersViewModel(
                repository,
                FakeLocationRepository(),
                this@RemindersViewModelTest.family,
                SendingWithoutSharing(canSend = true),
                FakePhoneSetup(),
            )
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }
}
