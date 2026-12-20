package com.nothomealone.location.places

import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.testServer
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.FakeLocationRepository
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.PlaceAlert
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ModulePermission
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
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
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class PlacesViewModelTest {
    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** The tab as Anna sees it, with [family] as the family list. */
    private fun TestScope.tab(
        repository: FakeLocationRepository = FakeLocationRepository(),
        permission: ModulePermission = ModulePermission.Edit,
        family: List<Member> = LocationStates.family,
    ): PlacesViewModel {
        val members =
            object : MembersRepository {
                override val members: Flow<LoadState<List<Member>>> = flowOf(LoadState.Content(family, LocationStates.LOADED_AT))
            }
        val session = MutableStateFlow<SessionState>(SessionState.SignedIn(testServer, LocationStates.annaSignedIn, Family("Nowakowie")))
        val model = PlacesViewModel(repository, members, session, flowOf(permission))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    @Test
    fun listsThePlacesWithHowManyOfTheMembersSwitchesAreOn() =
        runTest {
            val model = tab()

            val rows = (model.uiState.value.places as LoadState.Content).data

            assertEquals(listOf("School" to 4, "Home" to 2, "Swimming pool" to 0), rows.map { it.place.name to it.alertsOn })
            assertTrue(model.uiState.value.canEdit)
        }

    @Test
    fun withTheAlertsNotLoadedThePlacesShowWithoutACount() =
        runTest {
            val repository = FakeLocationRepository()
            repository.alertsState.value = LoadState.Error(IllegalStateException("offline"))
            val model = tab(repository)

            val rows = (model.uiState.value.places as LoadState.Content).data

            assertEquals(listOf(null, null, null), rows.map { it.alertsOn })
        }

    @Test
    fun viewOnlyMayNotAddAPlace() =
        runTest {
            val model = tab(permission = ModulePermission.View)

            assertFalse(model.uiState.value.canEdit)
        }

    /** As the place's screen has no row for them, an alert about a member removed or without Location access isn't counted. */
    @Test
    fun countsOnlyTheAlertsThePlacesScreenShows() =
        runTest {
            val repository = FakeLocationRepository()
            val aboutSomeoneGone = PlaceAlert(LocationStates.POOL_ID, "m9", onArrive = true, onLeave = true)
            repository.alertsState.value = LoadState.Content(LocationStates.annasAlerts + aboutSomeoneGone, LocationStates.LOADED_AT)
            val removedJan = LocationStates.family.map { if (it.id == "m4") it.copy(state = MemberState.Removed) else it }
            val model = tab(repository, family = removedJan)

            val rows = (model.uiState.value.places as LoadState.Content).data

            assertEquals(listOf(3, 1, 0), rows.map { it.alertsOn })
        }

    @Test
    fun countsEverySwitchOnForThePlaceOnly() {
        val everyone = setOf("m2", "m3", "m4", "m5")
        assertEquals(4, alertsOn(LocationStates.SCHOOL_ID, LocationStates.annasAlerts, everyone))
        assertEquals(0, alertsOn(LocationStates.POOL_ID, LocationStates.annasAlerts, everyone))
        assertEquals(2, alertsOn(LocationStates.SCHOOL_ID, LocationStates.annasAlerts, setOf("m2")))
    }
}
