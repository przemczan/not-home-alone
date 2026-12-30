package com.nothomealone.location.turnon

import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.FakeLocationRepository
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.LocationSwitch
import com.nothomealone.location.data.LocationSwitchChange
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.sharing.YourSharing
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** docs/location/decisions/0012-one-location-switch.md#turning-on */
@OptIn(ExperimentalCoroutinesApi::class)
class TurnOnModelTest {
    private val on =
        LocationStates.annasSharing.copy(
            location = LocationSwitch.On,
            stopped = false,
            pausedUntil = null,
            shareWith = listOf("m3"),
            temporaryShares = emptyList(),
        )
    private val off = on.copy(location = LocationSwitch.Off, stopped = true)
    private val sharing = MutableStateFlow<LoadState<YourSharing>>(LoadState.Loading)

    private fun loaded(settings: SharingSettings) =
        LoadState.Content(
            YourSharing(
                me = LocationStates.annaSignedIn,
                settings = settings,
                others = LocationStates.family.filter { it.id != "m1" },
                canEdit = true,
                now = LocationStates.NOW,
            ),
            LocationStates.NOW,
        )

    private fun TestScope.model(repository: FakeLocationRepository) =
        TurnOnModel(
            TurnOnLocation(repository),
            sharing,
            reminders = flowOf(0, 2),
            integrations = flowOf(null),
            scope = TestScope(UnconfinedTestDispatcher(testScheduler)),
        )

    @Test
    fun theNamesStayAsTheyWereWhenItWasAsked() =
        runTest {
            val model = model(FakeLocationRepository(sharing = off))
            model.ask(TurnOnFor.Switch)
            assertNull(model.uiState.value?.whoWillSee)

            sharing.value = loaded(off)
            sharing.value = loaded(off.copy(shareWith = listOf("m2", "m3")))

            assertEquals(
                WhoWillSee(listOf("m3")),
                model.uiState.value
                    ?.whoWillSee,
            )
            assertEquals(
                2,
                model.uiState.value
                    ?.question
                    ?.reminders,
            )
        }

    @Test
    fun savesOnlyThosePickedOneByOne() =
        runTest {
            val repository = FakeLocationRepository(sharing = off)
            sharing.value = loaded(off)
            val model = model(repository)
            model.ask(TurnOnFor.Reminder("Buy milk"))
            model.onChoosePeople(WhoWillSee(listOf("m2")))

            model.turnOn()

            assertEquals(
                listOf("changeSwitch ${LocationSwitchChange.On(shareWith = listOf("m2"), temporaryShareIds = emptyList())}"),
                repository.calls,
            )
        }

    @Test
    fun askedWhileOnItSavesNothingUnlessWhoSeesChanges() =
        runTest {
            val repository = FakeLocationRepository(sharing = on)
            sharing.value = loaded(on)
            val model = model(repository)
            model.ask(TurnOnFor.Switch)

            model.turnOn()
            assertTrue(repository.calls.isEmpty())

            model.onPick(TurnOnChoice.Nobody)
            model.turnOn()
            assertEquals(1, repository.calls.size)
        }
}
