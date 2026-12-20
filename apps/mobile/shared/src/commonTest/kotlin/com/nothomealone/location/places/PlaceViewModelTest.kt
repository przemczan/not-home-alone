package com.nothomealone.location.places

import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.FakeLocationRepository
import com.nothomealone.location.LocationStates
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ModulePermission
import io.ktor.http.Headers
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class PlaceViewModelTest {
    private val members =
        object : MembersRepository {
            override val members: Flow<LoadState<List<Member>>> = flowOf(LoadState.Content(LocationStates.family, LocationStates.LOADED_AT))
        }

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** [placeId]'s screen as [me] sees it, its notices gathered in [notices]. */
    private class Screen(
        val model: PlaceViewModel,
        val repository: FakeLocationRepository,
        val notices: List<PlaceNotice>,
    ) {
        val details: PlaceDetails? get() = (model.uiState.value.place as LoadState.Content).data
        val rows: List<AlertRow> get() = (model.uiState.value.alerts as LoadState.Content).data

        fun row(memberId: String): AlertRow = rows.first { it.member.id == memberId }

        val lastSave: String get() = repository.calls.last { it.startsWith("setPlaceAlerts") }
    }

    private fun TestScope.screen(
        placeId: String = LocationStates.SCHOOL_ID,
        me: SignedInMember = LocationStates.annaSignedIn,
        permission: ModulePermission = ModulePermission.Edit,
    ): Screen {
        val repository = FakeLocationRepository(members = LocationStates.atSchool)
        val session = MutableStateFlow<SessionState>(SessionState.SignedIn(testServer, me, Family("Nowakowie")))
        val model = PlaceViewModel(placeId, repository, members, session, flowOf(permission))
        val notices = mutableListOf<PlaceNotice>()
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.notices.collect { notices += it } }
        return Screen(model, repository, notices)
    }

    @Test
    fun showsWhoAddedThePlaceAndWhoIsThereNow() =
        runTest {
            val details = screen().details!!

            assertEquals("School", details.place.name)
            assertEquals("Tomek", details.addedBy?.displayName)
            assertEquals(listOf("Ola"), details.hereNow.map { it.member.displayName })
        }

    @Test
    fun aPlaceNoLongerInTheListIsGone() =
        runTest {
            assertNull(screen(placeId = "p-gone").details)
        }

    /** Design 4.3: a row per other member with Location access, Ewa greyed as she doesn't share with Anna now. */
    @Test
    fun listsTheMembersAlertsPerPersonGreyingWhoDoesntShare() =
        runTest {
            val rows = screen().rows

            assertEquals(listOf("Ola", "Tomek", "Jan", "Ewa"), rows.map { it.member.displayName })
            assertEquals(listOf(true to true, false to false, true to false, true to false), rows.map { it.onArrive to it.onLeave })
            assertEquals(listOf(true, true, true, false), rows.map { it.sharesWithYou })
        }

    @Test
    fun aSwitchSavesTheMembersWholeListWithThatRowChanged() =
        runTest {
            val screen = screen()

            screen.model.onLeave("m4", on = true)

            assertEquals(
                "setPlaceAlerts p-school/m2/true/true,p-school/m4/true/true,p-school/m5/true/false," +
                    "p-home/m2/true/false,p-home/m4/true/false",
                screen.lastSave,
            )
            assertTrue(screen.row("m4").onLeave)
        }

    @Test
    fun aNewAlertJoinsTheListAndOneTurnedOffLeavesIt() =
        runTest {
            val screen = screen()

            screen.model.onArrive("m3", on = true)
            assertTrue(screen.lastSave.endsWith(",p-school/m3/true/false"))

            screen.model.onArrive("m5", on = false)
            assertFalse("p-school/m5" in screen.lastSave)
            assertFalse(screen.row("m5").onArrive)
        }

    @Test
    fun aSwitchShowsAtOnceWhileItSaves() =
        runTest {
            val screen = screen()
            val answer = CompletableDeferred<Unit>()
            screen.repository.alertsAnswer = answer

            screen.model.onArrive("m3", on = true)
            assertTrue(screen.row("m3").onArrive)

            answer.complete(Unit)
            advanceUntilIdle()
            assertTrue(screen.row("m3").onArrive)
            assertEquals(emptyList(), screen.notices)
        }

    @Test
    fun aRefusedSaveShowsTheSwitchAsBeforeAndSaysSo() =
        runTest {
            val screen = screen()
            val answer = CompletableDeferred<Unit>()
            screen.repository.alertsAnswer = answer
            screen.repository.failure = IllegalStateException("offline")

            screen.model.onArrive("m3", on = true)
            assertTrue(screen.row("m3").onArrive)

            answer.complete(Unit)
            advanceUntilIdle()
            assertFalse(screen.row("m3").onArrive)
            assertEquals(listOf<PlaceNotice>(PlaceNotice.AlertsFailed), screen.notices)
        }

    /** The server refuses the whole list for an alert at a place deleted since, so it never goes. */
    @Test
    fun anAlertForAPlaceDeletedMeanwhileLeavesTheList() =
        runTest {
            val screen = screen()
            screen.repository.placesState.value =
                LoadState.Content(listOf(LocationStates.school, LocationStates.pool), LocationStates.LOADED_AT)

            screen.model.onLeave("m4", on = true)

            assertEquals("setPlaceAlerts p-school/m2/true/true,p-school/m4/true/true,p-school/m5/true/false", screen.lastSave)
        }

    @Test
    fun aQuickSecondChangeBuildsOnTheFirst() =
        runTest {
            val screen = screen()
            val answer = CompletableDeferred<Unit>()
            screen.repository.alertsAnswer = answer

            screen.model.onArrive("m3", on = true)
            screen.model.onLeave("m3", on = true)
            assertTrue(screen.row("m3").onArrive && screen.row("m3").onLeave)

            answer.complete(Unit)
            advanceUntilIdle()
            assertTrue(screen.lastSave.endsWith(",p-school/m3/true/true"))
            assertTrue(screen.row("m3").onArrive && screen.row("m3").onLeave)
            assertEquals(emptyList(), screen.notices)
        }

    /** The second change carries the first, so it never goes once the first is refused: the list loads again instead. */
    @Test
    fun aRefusedChangeDropsTheOneQueuedAfterItAndLoadsTheListAgain() =
        runTest {
            val screen = screen()
            val answer = CompletableDeferred<Unit>()
            screen.repository.alertsAnswer = answer
            screen.repository.failure = IllegalStateException("offline")

            screen.model.onArrive("m3", on = true)
            screen.model.onLeave("m3", on = true)

            answer.complete(Unit)
            advanceUntilIdle()
            assertEquals(1, screen.repository.calls.count { it.startsWith("setPlaceAlerts") })
            assertEquals("refreshPlaces", screen.repository.calls.last())
            assertFalse(screen.row("m3").onArrive || screen.row("m3").onLeave)
            assertEquals(listOf<PlaceNotice>(PlaceNotice.AlertsFailed), screen.notices)
        }

    @Test
    fun aParentMayDeleteAnyPlace() =
        runTest {
            assertTrue(screen(placeId = LocationStates.POOL_ID).details!!.mayDelete)
        }

    @Test
    fun aChildMayDeleteOnlyThePlacesTheyAdded() =
        runTest {
            val ola = LocationStates.olaSignedIn
            assertFalse(screen(me = ola).details!!.mayDelete)

            val olas = screen(me = ola)
            olas.repository.placesState.value =
                LoadState.Content(listOf(LocationStates.school.copy(createdBy = ola.id)), LocationStates.LOADED_AT)
            assertTrue(olas.details!!.mayDelete)
        }

    @Test
    fun anAdminMayDeleteAnyPlace() =
        runTest {
            assertTrue(screen(me = LocationStates.olaSignedIn.copy(isAdmin = true)).details!!.mayDelete)
        }

    @Test
    fun viewOnlyMayNeitherChangeNorDelete() =
        runTest {
            val details = screen(permission = ModulePermission.View).details!!

            assertFalse(details.mayEdit)
            assertFalse(details.mayDelete)
        }

    @Test
    fun deletingAsksFirstThenGoesBack() =
        runTest {
            val screen = screen()

            screen.model.onDelete()
            assertTrue(screen.model.uiState.value.askingToDelete)
            screen.model.onDeleteConfirmed()

            assertFalse(screen.model.uiState.value.askingToDelete)
            assertEquals("deletePlace p-school", screen.repository.calls.last())
            assertEquals(listOf<PlaceNotice>(PlaceNotice.Deleted), screen.notices)
        }

    @Test
    fun aDeleteRefusedAsForbiddenSaysWhoMayDelete() =
        runTest {
            val screen = screen()
            screen.repository.failure = ApiProblemException(ApiProblem("/problems/forbidden", "Forbidden", 403), Headers.Empty)

            screen.model.onDeleteConfirmed()

            assertEquals(listOf<PlaceNotice>(PlaceNotice.DeleteFailed(forbidden = true)), screen.notices)
        }
}
