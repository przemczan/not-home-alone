package com.nothomealone.location.ui.map

import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.FakeLocationRepository
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.MapWatching
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.phone.LocationFix
import com.nothomealone.modules.ModulePermission
import io.ktor.http.Headers
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds

@OptIn(ExperimentalCoroutinesApi::class)
class LocationMapViewModelTest {
    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** The phone's own position, as the map would read it; null while the app may not. */
    private val phone = MutableStateFlow<LocationFix?>(null)

    /** Anna's map on [repository], with edit on Location, its watching sent in the test's own scope. */
    private fun TestScope.model(repository: FakeLocationRepository): LocationMapViewModel {
        val watching = MapWatching(repository, CoroutineScope(backgroundScope.coroutineContext + UnconfinedTestDispatcher(testScheduler)))
        val model = LocationMapViewModel(repository, watching, phone, flowOf(ModulePermission.Edit))
        // Keeps the state flow live, as the screen does.
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    @Test
    fun showsWhoSharesNewestFirstWithThePlacesAndTheMembersAlerts() =
        runTest {
            val state = model(FakeLocationRepository()).uiState.value

            assertEquals(listOf("m2", "m3", "m4"), (state.members as LoadState.Content).data.sharing.map { it.member.id })
            assertEquals(LocationStates.places, state.places)
            assertEquals(LocationStates.annasAlerts, state.alerts)
            assertTrue(state.canEdit)
        }

    @Test
    fun aPersonsCardAndAPlacesCardOpenInEachOthersPlace() =
        runTest {
            val model = model(FakeLocationRepository())

            model.select("m3")
            assertEquals(
                "Tomek",
                model.uiState.value.selected
                    ?.member
                    ?.displayName,
            )

            model.openPlace(LocationStates.SCHOOL_ID)
            assertNull(model.uiState.value.selected)
            assertEquals(LocationStates.school, model.uiState.value.openPlace)

            model.openPlace(null)
            assertNull(model.uiState.value.openPlace)
        }

    @Test
    fun theCardClosesWhenItsMemberLeavesTheList() =
        runTest {
            val repository = FakeLocationRepository()
            val model = model(repository)
            model.select("m3")

            repository.membersState.value = LoadState.Content(LocationStates.sharing.take(1), LocationStates.LOADED_AT)

            assertNull(model.uiState.value.selected)
        }

    @Test
    fun theShownMapWatchesItsMembersAndRenewsEveryMinute() =
        runTest {
            val repository = FakeLocationRepository()
            val model = model(repository)

            model.mapShown()
            runCurrent()
            advanceTimeBy(1.minutes + 1.seconds)

            assertEquals(listOf("reloadMap", "setWatching m2,m3,m4", "setWatching m2,m3,m4"), repository.calls)
            model.mapHidden()
        }

    @Test
    fun theMapWatchesAgainWhenItsMembersChange() =
        runTest {
            val repository = FakeLocationRepository()
            val model = model(repository)
            model.mapShown()
            runCurrent()

            repository.membersState.value = LoadState.Content(LocationStates.sharing.take(2), LocationStates.LOADED_AT)
            runCurrent()

            assertEquals(listOf("reloadMap", "setWatching m2,m3,m4", "setWatching m2,m3"), repository.calls)
            model.mapHidden()
        }

    @Test
    fun aHiddenMapStopsWatchingAndRenewsNoMore() =
        runTest {
            val repository = FakeLocationRepository()
            val model = model(repository)
            model.mapShown()
            runCurrent()

            model.mapHidden()
            advanceTimeBy(2.minutes)

            assertEquals(listOf("reloadMap", "setWatching m2,m3,m4", "setWatching "), repository.calls)
        }

    @Test
    fun nothingIsWatchedUntilTheListLoads() =
        runTest {
            val repository = FakeLocationRepository()
            repository.membersState.value = LoadState.Loading
            val model = model(repository)

            model.mapShown()
            runCurrent()

            assertEquals(listOf("reloadMap"), repository.calls)
            model.mapHidden()
        }

    @Test
    fun pullToRefreshLoadsTheMapAgainWithTheList() =
        runTest {
            val repository = FakeLocationRepository()

            model(repository).refresh()

            assertEquals(listOf("reloadMap", "refreshMembersOnMap"), repository.calls)
        }

    @Test
    fun youAreKeptApartFromTheOthersAndDrawnAtYourLastSharedPosition() =
        runTest {
            val state = model(FakeLocationRepository()).uiState.value

            assertEquals("m1", state.you?.member?.id)
            val dot = state.yourDot
            assertEquals(LocationStates.you.latest?.position, dot?.position)
            assertEquals(false, dot?.fromThisPhone)
            assertEquals(true, dot?.seenByFamily)
        }

    @Test
    fun theOpenMapDrawsYouAtThePhonesOwnPositionAndAsksForItOnlyWhileShown() =
        runTest {
            val repository = FakeLocationRepository()
            repository.membersState.value =
                LoadState.Content(
                    LocationStates.sharing.map { if (it.isYou) it.copy(sharing = SharingState.Paused) else it },
                    LocationStates.LOADED_AT,
                )
            val model = model(repository)
            phone.value = LocationFix(latitude = 52.25, longitude = 21.03, accuracyM = 8.0, recordedAt = LocationStates.NOW)
            assertEquals(0, phone.subscriptionCount.value)
            assertEquals(
                false,
                model.uiState.value.yourDot
                    ?.fromThisPhone,
            )

            model.mapShown()
            runCurrent()
            val dot = model.uiState.value.yourDot
            assertEquals(LatLng(52.25, 21.03), dot?.position)
            assertEquals(8.0, dot?.accuracyMeters)
            assertEquals(true, dot?.fromThisPhone)
            // Paused: only you see the dot, grey.
            assertEquals(false, dot?.seenByFamily)

            model.mapHidden()
            runCurrent()
            assertEquals(0, phone.subscriptionCount.value)
            assertEquals(
                LocationStates.you.latest?.position,
                model.uiState.value.yourDot
                    ?.position,
            )
        }

    /** Tomek's newest position, [ago] before [LocationStates.NOW]: the one shown, or a newer one his phone sent. */
    private fun tomekSeen(ago: Duration) =
        LocationStates.sharing.map {
            if (it.member.id == "m3") LocationStates.onMap(it.member, ago = ago, place = null, battery = 90) else it
        }

    private fun problem(
        status: Int,
        type: String,
    ) = ApiProblemException(ApiProblem(type = type, title = "Problem", status = status), Headers.Empty)

    @Test
    fun locateAsksTheServerAndShowsLocatingWithAPulsingMarker() =
        runTest {
            val repository = FakeLocationRepository()
            val model = model(repository)

            model.locate("m3")
            runCurrent()

            assertEquals(listOf("locate m3"), repository.calls)
            assertEquals(
                LocateStep.Locating,
                model.uiState.value.locates["m3"]
                    ?.step,
            )
            assertEquals(setOf("m3"), model.uiState.value.locatingIds)
        }

    @Test
    fun aNewerPositionEndsLocating() =
        runTest {
            val repository = FakeLocationRepository()
            val model = model(repository)
            model.locate("m3")
            runCurrent()

            repository.membersState.value = LoadState.Content(tomekSeen(ago = 0.seconds), LocationStates.LOADED_AT)

            assertNull(model.uiState.value.locates["m3"])
            assertEquals(emptySet(), model.uiState.value.locatingIds)
        }

    @Test
    fun theSamePositionLoadedAgainDoesNotEndIt() =
        runTest {
            val repository = FakeLocationRepository()
            val model = model(repository)
            model.locate("m3")
            runCurrent()

            repository.membersState.value = LoadState.Content(tomekSeen(ago = 5.minutes), LocationStates.LOADED_AT)

            assertEquals(
                LocateStep.Locating,
                model.uiState.value.locates["m3"]
                    ?.step,
            )
        }

    @Test
    fun withoutANewerPositionWithinTheWaitItSaysNoAnswerAndAsksAgain() =
        runTest {
            val repository = FakeLocationRepository()
            val model = model(repository)
            model.locate("m3")
            runCurrent()

            advanceTimeBy(LOCATE_ANSWER_WAIT - 1.seconds)
            assertEquals(
                LocateStep.Locating,
                model.uiState.value.locates["m3"]
                    ?.step,
            )
            advanceTimeBy(2.seconds)
            assertEquals(
                LocateStep.NoAnswer,
                model.uiState.value.locates["m3"]
                    ?.step,
            )

            model.locate("m3")
            runCurrent()
            assertEquals(
                LocateStep.Locating,
                model.uiState.value.locates["m3"]
                    ?.step,
            )
            assertEquals(listOf("locate m3", "locate m3"), repository.calls)
        }

    @Test
    fun aPositionAfterNoAnswerClearsIt() =
        runTest {
            val repository = FakeLocationRepository()
            val model = model(repository)
            model.locate("m3")
            runCurrent()
            advanceTimeBy(LOCATE_ANSWER_WAIT + 1.seconds)

            repository.membersState.value = LoadState.Content(tomekSeen(ago = 0.seconds), LocationStates.LOADED_AT)

            assertNull(model.uiState.value.locates["m3"])
        }

    @Test
    fun theServerRefusingSaysWhy() =
        runTest {
            val refusals =
                listOf(
                    problem(409, "/problems/no-phone-to-reach") to LocateStep.NoPhone,
                    problem(429, "/problems/rate-limited") to LocateStep.TooSoon,
                    problem(403, "/problems/not-shared-with-you") to LocateStep.Failed,
                    IllegalStateException("offline") to LocateStep.Failed,
                )
            for ((failure, step) in refusals) {
                val repository = FakeLocationRepository()
                repository.locateFailure = failure
                val model = model(repository)

                model.locate("m3")
                runCurrent()

                assertEquals(
                    step,
                    model.uiState.value.locates["m3"]
                        ?.step,
                    "$failure",
                )
                assertTrue(
                    model.uiState.value.locatingIds
                        .isEmpty(),
                )
            }
        }
}
