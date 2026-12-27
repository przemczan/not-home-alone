package com.nothomealone.location.places

import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.FakeLocationRepository
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.AddressKind
import com.nothomealone.location.data.PlaceDraft
import com.nothomealone.location.data.PlaceIcon
import com.nothomealone.location.map.LatLng
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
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
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class PlaceFormViewModelTest {
    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private class Form(
        val model: PlaceFormViewModel,
        val repository: FakeLocationRepository,
        val notices: List<PlaceFormNotice>,
    ) {
        val state: PlaceFormUiState get() = model.uiState.value
    }

    private fun TestScope.form(
        placeId: String? = null,
        repository: FakeLocationRepository = FakeLocationRepository(),
        from: NewPlaceFrom = NewPlaceFrom(),
        asHome: Boolean = false,
        me: SignedInMember = LocationStates.annaSignedIn,
    ): Form {
        val session = MutableStateFlow<SessionState>(SessionState.SignedIn(testServer, me, Family("Nowakowie")))
        val model = PlaceFormViewModel(placeId, repository, session, from, asHome)
        val notices = mutableListOf<PlaceFormNotice>()
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.notices.collect { notices += it } }
        return Form(model, repository, notices)
    }

    private val pin = LatLng(52.25, 21.05)

    @Test
    fun aNewPlaceStartsAt150MetresWhereSomeoneOnTheMapIs() =
        runTest {
            val state = form().state

            assertEquals(150, state.radiusMeters)
            assertEquals(LatLng(52.2297, 21.0122), state.start)
            assertNull(state.centre)
            assertTrue(state.ready)
        }

    /** A family's first place with nobody on the map: the map shows its own view, which is no spot to save. */
    @Test
    fun withNowhereToStartNothingIsSavedUntilASpotIsPicked() =
        runTest {
            val form = form(repository = FakeLocationRepository(members = emptyList(), places = emptyList()))
            form.model.name.setTextAndPlaceCursorAtEnd("Home")

            assertNull(form.state.start)
            assertFalse(form.state.canSave(form.model.name.text))
            form.model.save()
            assertFalse(form.repository.calls.any { it.startsWith("addPlace") })

            form.model.onSpotPicked(pin)
            assertTrue(form.state.canSave(form.model.name.text))
            form.model.save()
            assertEquals("addPlace ${PlaceDraft("Home", pin, 150)}", form.repository.calls.last())
        }

    @Test
    fun savePlaceIsOffUntilThereIsAName() =
        runTest {
            val form = form()
            form.model.onSpotPicked(pin)

            assertFalse(form.state.canSave(form.model.name.text))
            form.model.name.setTextAndPlaceCursorAtEnd("Grandma's")
            assertTrue(form.state.canSave(form.model.name.text))
        }

    /** B.6: a school found by the search starts there, named, with the school's icon and its address on top. */
    @Test
    fun aNamedPlaceFoundStartsWithItsNameIconAndAddress() =
        runTest {
            val school = LatLng(52.2297, 21.0122)
            val from =
                NewPlaceFrom(school, "Szkoła Podstawowa nr 12", "Szkoła Podstawowa nr 12", "Śródmieście", AddressKind.School)
            val form = form(from = from)

            assertEquals("Szkoła Podstawowa nr 12", "${form.model.name.text}")
            assertEquals(PlaceIcon.School, form.state.icon)
            assertEquals(school, form.state.start)
            assertEquals("Szkoła Podstawowa nr 12, Śródmieście", form.state.address)

            form.model.onSpotPicked(pin)
            assertNull(form.state.address)
        }

    @Test
    fun theIconPickedIsSaved() =
        runTest {
            val form = form(from = NewPlaceFrom(address = "Puławska 12", kind = AddressKind.Address))
            assertEquals(PlaceIcon.Pin, form.state.icon)
            form.model.name.setTextAndPlaceCursorAtEnd("Grandma's")
            form.model.onSpotPicked(pin)

            form.model.onIconChange(PlaceIcon.FamilyHome)
            form.model.save()

            assertEquals("addPlace ${PlaceDraft("Grandma's", pin, 150, PlaceIcon.FamilyHome)}", form.repository.calls.last())
        }

    @Test
    fun aNameIsNeeded() =
        runTest {
            val form = form()
            form.model.onSpotPicked(pin)
            form.model.name.setTextAndPlaceCursorAtEnd("   ")

            form.model.save()

            assertTrue(form.state.checked)
            assertFalse(form.repository.calls.any { it.startsWith("addPlace") })
        }

    @Test
    fun savesTheTrimmedNameAtThePinWithTheRadius() =
        runTest {
            val form = form()
            form.model.name.setTextAndPlaceCursorAtEnd("  Ewa's  ")
            form.model.onSpotPicked(pin)
            repeat(3) { form.model.onRadiusStep(larger = true) }

            form.model.save()

            assertEquals("addPlace ${PlaceDraft("Ewa's", pin, 300)}", form.repository.calls.last())
            assertEquals(listOf<PlaceFormNotice>(PlaceFormNotice.Saved("p1")), form.notices)
        }

    @Test
    fun aSecondTapWhileSavingAddsThePlaceOnce() =
        runTest {
            val form = form()
            form.model.name.setTextAndPlaceCursorAtEnd("Ewa's")
            form.model.onSpotPicked(pin)

            form.model.save()
            form.model.save()

            assertEquals(1, form.repository.calls.count { it.startsWith("addPlace") })
            assertTrue(form.state.saving)
        }

    @Test
    fun theRadiusStaysWithin50MetresAnd1Kilometre() {
        assertEquals(50, nextRadius(50, larger = false))
        assertEquals(1000, nextRadius(1000, larger = true))
        // One the web's slider left between the steps goes to the next step.
        assertEquals(200, nextRadius(160, larger = true))
        assertEquals(150, nextRadius(160, larger = false))
    }

    @Test
    fun aRefusedSaveSaysSoAndKeepsTheForm() =
        runTest {
            val form = form()
            form.repository.failure = IllegalStateException("offline")
            form.model.name.setTextAndPlaceCursorAtEnd("Ewa's")
            form.model.onSpotPicked(pin)

            form.model.save()

            assertIs<PlaceFormNotice.Failed>(form.notices.single())
            assertEquals("Ewa's", "${form.model.name.text}")
            assertFalse(form.state.saving)
        }

    @Test
    fun anEditedPlaceStartsAsItIsAndSavesTheChange() =
        runTest {
            val form = form(LocationStates.SCHOOL_ID)

            assertEquals("School", "${form.model.name.text}")
            assertEquals(150, form.state.radiusMeters)
            assertEquals(LocationStates.school.centre, form.state.start)
            assertEquals(LocationStates.school.centre, form.state.centre)

            repeat(3) { form.model.onRadiusStep(larger = true) }
            form.model.save()

            assertEquals(
                "changePlace p-school ${PlaceDraft("School", LocationStates.school.centre, 300, PlaceIcon.School)}",
                form.repository.calls.last(),
            )
            assertEquals(listOf<PlaceFormNotice>(PlaceFormNotice.Saved(LocationStates.SCHOOL_ID)), form.notices)
        }

    @Test
    fun onlyAFormThatDiffersFromItsStartHasChanges() =
        runTest {
            val form = form(LocationStates.SCHOOL_ID)
            assertFalse(form.state.hasChanges("School "))
            assertTrue(form.state.hasChanges("Ola's school"))

            form.model.onRadiusStep(larger = true)
            assertTrue(form.state.hasChanges("School"))
            form.model.onRadiusStep(larger = false)
            assertFalse(form.state.hasChanges("School"))
        }

    @Test
    fun anEditedPlaceDeletedMeanwhileIsGone() =
        runTest {
            val form = form("p-gone")

            assertEquals(LoadState.Content(null, LocationStates.LOADED_AT), form.state.place)
            assertFalse(form.state.ready)
        }

    /** From the suggestion of which place is Home; the mark goes after the rest, and which place loses it shows. */
    @Test
    fun aParentMarksThePlaceAsHomeInPlaceOfAnother() =
        runTest {
            val places = LocationStates.placesWithHome(LocationStates.SCHOOL_ID)
            val form = form(LocationStates.HOME_ID, FakeLocationRepository(places = places), asHome = true)

            assertEquals("School", form.state.home?.replaces)
            assertFalse(form.state.hasChanges("Home"))
            form.model.save()

            assertEquals("setHome p-home true", form.repository.calls.last())
            assertEquals(listOf<PlaceFormNotice>(PlaceFormNotice.Saved(LocationStates.HOME_ID)), form.notices)
        }

    @Test
    fun theHomeSwitchIsForParentsOnAServerThatKnowsHome() =
        runTest {
            val knows = FakeLocationRepository(places = LocationStates.placesWithHome())
            val firstPlace = FakeLocationRepository(places = emptyList())
            firstPlace.homeOrAwayState.value = LoadState.Content(LocationStates.annaAway, LocationStates.LOADED_AT)

            assertEquals(HomeMark(isHome = false), form(repository = knows).state.home)
            assertEquals(HomeMark(isHome = false), form(repository = firstPlace).state.home)
            assertNull(form(repository = knows, me = LocationStates.olaSignedIn).state.home)
            assertNull(form().state.home)
        }

    /** An edited place's form stays to try again; a new place is added by then, so it opens and says so. */
    @Test
    fun aHomeMarkThatCouldntBeSavedSaysSo() =
        runTest {
            val repository = FakeLocationRepository(places = LocationStates.placesWithHome())
            repository.homeFailure = IllegalStateException("offline")
            val edited = form(LocationStates.HOME_ID, repository)
            edited.model.onHomeChange(true)
            assertTrue(edited.state.hasChanges("Home"))
            edited.model.save()
            assertEquals(listOf<PlaceFormNotice>(PlaceFormNotice.HomeFailed), edited.notices)
            assertFalse(edited.state.saving)

            val new = form(repository = repository)
            new.model.name.setTextAndPlaceCursorAtEnd("Lipowa 12")
            new.model.onSpotPicked(pin)
            new.model.onHomeChange(true)
            new.model.save()
            assertEquals(listOf<PlaceFormNotice>(PlaceFormNotice.Saved("p1", homeNotSaved = true)), new.notices)
        }
}
