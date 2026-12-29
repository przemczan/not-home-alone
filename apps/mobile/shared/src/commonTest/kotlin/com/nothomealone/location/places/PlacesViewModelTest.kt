package com.nothomealone.location.places

import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.FakeConnectionsChoiceRepository
import com.nothomealone.location.FakeLocationRepository
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.data.PlaceAlert
import com.nothomealone.members.Member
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

    /** The list as Anna sees it. */
    private fun TestScope.tab(
        repository: FakeLocationRepository = FakeLocationRepository(),
        permission: ModulePermission = ModulePermission.Edit,
        me: SignedInMember = LocationStates.annaSignedIn,
        choice: ConnectionsChoice? = LocationStates.annaKnown,
    ): PlacesViewModel {
        val members =
            object : MembersRepository {
                override val members: Flow<LoadState<List<Member>>> =
                    flowOf(LoadState.Content(LocationStates.family, LocationStates.LOADED_AT))
            }
        val session = MutableStateFlow<SessionState>(SessionState.SignedIn(testServer, me, Family("Nowakowie")))
        val model = PlacesViewModel(repository, members, FakeConnectionsChoiceRepository(choice), session, flowOf(permission))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    @Test
    fun listsThePlacesWithTheMembersAlerts() =
        runTest {
            val model = tab()

            val rows = (model.uiState.value.places as LoadState.Content).data

            assertEquals(
                listOf(
                    "School" to PlaceAlertsOn(true, true),
                    "Home" to PlaceAlertsOn(true, false),
                    "Swimming pool" to PlaceAlertsOn(false, false),
                ),
                rows.map { it.place.name to it.alerts },
            )
            assertTrue(model.uiState.value.canEdit)
        }

    @Test
    fun withTheAlertsNotLoadedThePlacesShowWithoutThem() =
        runTest {
            val repository = FakeLocationRepository()
            repository.alertsState.value = LoadState.Error(IllegalStateException("offline"))
            val model = tab(repository)

            val rows = (model.uiState.value.places as LoadState.Content).data

            assertEquals(listOf(null, null, null), rows.map { it.alerts })
        }

    @Test
    fun onlyAParentWhoMayEditIsAskedToChooseAPlaceWhileAConnectionAsksAndNoneIsTicked() =
        runTest {
            fun places(vararg ticked: String) = FakeLocationRepository(places = LocationStates.placesTicked(*ticked))
            val nothingAsks = LocationStates.annaKnown.copy(connections = emptyList())

            assertTrue(tab(places()).uiState.value.noneTicked)
            assertFalse(tab(places(LocationStates.SCHOOL_ID)).uiState.value.noneTicked)
            assertFalse(tab(places(), choice = nothingAsks).uiState.value.noneTicked)
            assertFalse(tab(places(), permission = ModulePermission.View).uiState.value.noneTicked)
            assertFalse(tab(places(), me = LocationStates.olaSignedIn).uiState.value.noneTicked)
        }

    @Test
    fun viewOnlyMayNotAddAPlace() =
        runTest {
            val model = tab(permission = ModulePermission.View)

            assertFalse(model.uiState.value.canEdit)
        }

    /** As the place's screen has no row for them, an alert about a member removed or without Location access doesn't show. */
    @Test
    fun mindsOnlyTheAlertsThePlacesScreenShows() =
        runTest {
            val repository = FakeLocationRepository()
            val aboutSomeoneGone = PlaceAlert(LocationStates.POOL_ID, "m9", onArrive = true, onLeave = true)
            repository.alertsState.value = LoadState.Content(LocationStates.annasAlerts + aboutSomeoneGone, LocationStates.LOADED_AT)
            val model = tab(repository)

            val rows = (model.uiState.value.places as LoadState.Content).data

            assertEquals(PlaceAlertsOn(arrive = false, leave = false), rows.last().alerts)
        }
}
