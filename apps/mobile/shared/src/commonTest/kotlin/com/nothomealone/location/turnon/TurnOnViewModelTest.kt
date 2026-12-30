package com.nothomealone.location.turnon

import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.FakeLocationRepository
import com.nothomealone.location.LocationSetupRoute
import com.nothomealone.location.LocationStates
import com.nothomealone.location.LocationTurnOnRoute
import com.nothomealone.location.data.LocationSwitch
import com.nothomealone.location.setup.FakePhoneSetup
import com.nothomealone.location.setup.PhoneReadiness
import com.nothomealone.location.sharing.YourSharing
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** docs/location/decisions/0012-one-location-switch.md#turning-on */
@OptIn(ExperimentalCoroutinesApi::class)
class TurnOnViewModelTest {
    private val repository = FakeLocationRepository()
    private val turnedOn = mutableListOf<Boolean>()

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun model(readiness: PhoneReadiness): TurnOnViewModel {
        val annas =
            YourSharing(
                me = LocationStates.annaSignedIn,
                settings =
                    LocationStates.annasSharing.copy(
                        location = LocationSwitch.Off,
                        stopped = true,
                        shareWith = emptyList(),
                        temporaryShares = emptyList(),
                    ),
                others = LocationStates.family.filter { it.id != "m1" },
                canEdit = true,
                now = LocationStates.NOW,
            )
        return TurnOnViewModel(
            TurnOnModels(repository, flowOf(LoadState.Content(annas, LocationStates.NOW)), flowOf(0), flowOf(null)),
            FakePhoneSetup(readiness),
            turnedOn::add,
        )
    }

    @Test
    fun aPhoneThatDoesNotAllowLocationAllTheTimeGetsTheStepWithTheDisclosure() =
        runTest {
            val model = model(PhoneReadiness(background = false))
            val share = TurnOnFor.Share(listOf("m2"), LocationStates.NOW)

            model.ask(share)

            assertNull(model.uiState.value)
            assertEquals(share, (model.toPush.first() as LocationTurnOnRoute).turnOnFor)
            assertTrue(repository.calls.isEmpty())
        }

    @Test
    fun aPhoneThatAllowsItIsAskedInThePanelThenGetsTheStepsStillDue() =
        runTest {
            val model = model(PhoneReadiness(batteryOptimised = true))

            model.ask(TurnOnFor.Switch)
            assertNotNull(model.uiState.value)
            assertTrue(repository.calls.isEmpty())
            model.onTurnOn()

            assertNull(model.uiState.value)
            // Nobody sees them and nothing else needs it.
            assertEquals(listOf(false), turnedOn)
            assertEquals(LocationSetupRoute(everyUse = true), model.toPush.first())
        }
}
