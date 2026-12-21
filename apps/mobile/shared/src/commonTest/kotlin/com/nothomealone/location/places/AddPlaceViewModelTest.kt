package com.nothomealone.location.places

import com.nothomealone.location.FakeLocationRepository
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.AddressKind
import com.nothomealone.location.data.AddressResult
import com.nothomealone.location.data.AddressSearchOutcome
import com.nothomealone.location.data.AddressSearchSource
import com.nothomealone.location.data.Place
import com.nothomealone.location.map.LatLng
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class AddPlaceViewModelTest {
    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun TestScope.search(repository: FakeLocationRepository = FakeLocationRepository()): AddPlaceViewModel {
        val model = AddPlaceViewModel("", repository)
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    /** [name], [metres] north of Anna's last shared position. */
    private fun result(
        name: String,
        metres: Int,
        kind: AddressKind = AddressKind.Address,
    ) = AddressResult(
        name,
        "Śródmieście, Warszawa",
        kind,
        LatLng(
            LocationStates.you.latest!!
                .position.latitude + metres / 111_320.0,
            21.0105,
        ),
    )

    @Test
    fun theFamilysPlacesMatchWithoutAccentsAndComeFirst() =
        runTest {
            val grandmas = Place("p-babcia", "U Babci Łucji", LatLng(52.21, 21.0), radiusMeters = 150, createdBy = "m1")
            val repository = FakeLocationRepository(places = LocationStates.places + grandmas)
            repository.searchAnswers["lucji"] =
                AddressSearchOutcome.Found(AddressSearchSource.MapFile, listOf(result("Łucji Street", 900, AddressKind.Street)))
            val model = search(repository)

            model.onQueryChange("lucji", "pl")
            advanceUntilIdle()

            val state = model.uiState.value
            assertEquals(listOf("p-babcia"), state.family.map { it.place.id })
            assertEquals(listOf(8..12), state.family.single().matches)
            val shown = assertIs<AddressResults.Shown>(state.results)
            assertEquals(listOf(0..4), shown.results.single().matches)
        }

    @Test
    fun resultsComeNearestFirstAtMostEight() =
        runTest {
            val repository = FakeLocationRepository()
            val far = (1..10).map { result("Puławska ${it * 10}", metres = 2_000 - it * 150) }
            repository.searchAnswers["pulawska"] = AddressSearchOutcome.Found(AddressSearchSource.MapFile, far)
            val model = search(repository)

            model.onQueryChange("pulawska", "en")
            advanceUntilIdle()

            val shown = assertIs<AddressResults.Shown>(model.uiState.value.results)
            assertEquals((10 downTo 3).map { "Puławska ${it * 10}" }, shown.results.map { it.result.name })
            assertTrue(shown.results.zipWithNext().all { (a, b) -> a.distanceMetres!! <= b.distanceMetres!! })
        }

    @Test
    fun withoutAPositionTheServersOrderStays() =
        runTest {
            val repository = FakeLocationRepository(members = LocationStates.sharing.filter { !it.isYou })
            val found = listOf(result("Puławska 120", 4_600), result("Puławska 12", 1_200))
            repository.searchAnswers["pulawska 12"] = AddressSearchOutcome.Found(AddressSearchSource.MapTiler, found)
            val model = search(repository)

            model.onQueryChange("pulawska 12", "en")
            advanceUntilIdle()

            val shown = assertIs<AddressResults.Shown>(model.uiState.value.results)
            assertEquals(listOf("Puławska 120", "Puławska 12"), shown.results.map { it.result.name })
            assertEquals(listOf(null, null), shown.results.map { it.distanceMetres })
            assertEquals(AddressSearchSource.MapTiler, model.uiState.value.source)
            assertFalse(model.uiState.value.canUseWhereIAm)
        }

    @Test
    fun nothingFoundSaysSoAndNowhereToSearchShowsOnlyTheWaysIn() =
        runTest {
            val repository = FakeLocationRepository()
            repository.searchAnswers["openfreemap"] = AddressSearchOutcome.Found(null, emptyList())
            val model = search(repository)

            model.onQueryChange("dentysta", "pl")
            advanceUntilIdle()
            assertTrue(model.uiState.value.nothingFound)

            model.onQueryChange("openfreemap", "pl")
            advanceUntilIdle()
            assertEquals(AddressResults.NowhereToSearch, model.uiState.value.results)
            assertTrue(model.uiState.value.showsWaysIn)
        }

    @Test
    fun theWordsAreSearchedOnceTheyRestAndFromTheThirdLetter() =
        runTest {
            val repository = FakeLocationRepository()
            val model = search(repository)

            model.onQueryChange("pu", "en")
            advanceUntilIdle()
            model.onQueryChange("pul", "en")
            advanceTimeBy(AddPlaceViewModel.DEBOUNCE_MILLIS - 100)
            model.onQueryChange("pula", "en")
            advanceUntilIdle()

            assertEquals(listOf("searchAddresses pula en"), repository.calls.filter { it.startsWith("searchAddresses") })
        }

    @Test
    fun aNewerSearchTakesThePlaceOfOneOnItsWay() =
        runTest {
            val repository = FakeLocationRepository()
            repository.searchAnswers["pula"] = AddressSearchOutcome.Found(AddressSearchSource.MapFile, listOf(result("Pułaskiego 1", 300)))
            repository.searchAnswers["pulaw"] = AddressSearchOutcome.Found(AddressSearchSource.MapFile, listOf(result("Puławska 12", 500)))
            val slow = CompletableDeferred<Unit>()
            repository.searchAnswer = slow
            val model = search(repository)

            model.onQueryChange("pula", "pl")
            advanceTimeBy(AddPlaceViewModel.DEBOUNCE_MILLIS + 1)
            model.onQueryChange("pulaw", "pl")
            slow.complete(Unit)
            advanceUntilIdle()

            val shown = assertIs<AddressResults.Shown>(model.uiState.value.results)
            assertEquals(listOf("Puławska 12"), shown.results.map { it.result.name })
        }

    @Test
    fun aFailedSearchSaysSoAndTriesAgain() =
        runTest {
            val repository = FakeLocationRepository()
            repository.searchAnswers["school"] = AddressSearchOutcome.Failed(IllegalStateException("offline"))
            val model = search(repository)

            model.onQueryChange("school", "en")
            advanceUntilIdle()
            assertEquals(AddressResults.Failed, model.uiState.value.results)
            assertTrue(model.uiState.value.showsWaysIn)

            repository.searchAnswers.remove("school")
            model.retry()
            advanceUntilIdle()
            assertIs<AddressResults.Shown>(model.uiState.value.results)
        }

    @Test
    fun aNamedPlaceGoesOnWithItsNameAndAnAddressWithout() {
        val school = AddressResult("Szkoła Podstawowa nr 12", "Śródmieście", AddressKind.School, LatLng(52.23, 21.01))
        val address = AddressResult("Puławska 12", "Śródmieście, Warszawa", AddressKind.Address, LatLng(52.21, 21.02))

        assertEquals("Szkoła Podstawowa nr 12", newPlaceRouteFor(school, "szkola").name)
        assertEquals("school", newPlaceRouteFor(school, "szkola").kind)
        assertEquals("", newPlaceRouteFor(address, "pulawska 12").name)
        assertEquals("pulawska 12", newPlaceRouteFor(address, "pulawska 12").query)
    }
}
