package com.nothomealone.location.places

import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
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
    ): Form {
        val session = MutableStateFlow<SessionState>(SessionState.SignedIn(testServer, LocationStates.annaSignedIn, Family("Nowakowie")))
        val model = PlaceFormViewModel(placeId, repository, session, from)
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
    fun withNowhereToStartNothingIsSavedUntilTheMapIsMoved() =
        runTest {
            val form = form(repository = FakeLocationRepository(members = emptyList(), places = emptyList()))
            form.model.name.setTextAndPlaceCursorAtEnd("Home")

            assertNull(form.state.start)
            assertFalse(form.state.canSave(form.model.name.text))
            form.model.save()
            assertFalse(form.repository.calls.any { it.startsWith("addPlace") })

            form.model.onCentreChange(pin)
            assertTrue(form.state.canSave(form.model.name.text))
            form.model.save()
            assertEquals("addPlace ${PlaceDraft("Home", pin, 150)}", form.repository.calls.last())
        }

    @Test
    fun savePlaceIsOffUntilThereIsAName() =
        runTest {
            val form = form()
            form.model.onCentreChange(pin)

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
                NewPlaceFrom(school, "Szkoła Podstawowa nr 12", "Szkoła Podstawowa nr 12", "Śródmieście", AddressKind.School, "szkola")
            val form = form(from = from)

            assertEquals("Szkoła Podstawowa nr 12", "${form.model.name.text}")
            assertEquals(PlaceIcon.School, form.state.icon)
            assertEquals(school, form.state.start)
            assertEquals(FoundAt("Szkoła Podstawowa nr 12", "Śródmieście", AddressKind.School), form.state.address)
        }

    @Test
    fun theIconPickedIsSaved() =
        runTest {
            val form = form(from = NewPlaceFrom(address = "Puławska 12", kind = AddressKind.Address))
            assertEquals(PlaceIcon.Pin, form.state.icon)
            form.model.name.setTextAndPlaceCursorAtEnd("Grandma's")
            form.model.onCentreChange(pin)

            form.model.onIconChange(PlaceIcon.FamilyHome)
            form.model.save()

            assertEquals("addPlace ${PlaceDraft("Grandma's", pin, 150, PlaceIcon.FamilyHome)}", form.repository.calls.last())
        }

    @Test
    fun aNameIsNeeded() =
        runTest {
            val form = form()
            form.model.onCentreChange(pin)
            form.model.name.setTextAndPlaceCursorAtEnd("   ")

            form.model.save()

            assertTrue(form.state.checked)
            assertFalse(form.repository.calls.any { it.startsWith("addPlace") })
        }

    @Test
    fun nothingIsSavedBeforeTheMapGivesThePinsSpot() =
        runTest {
            val form = form()
            form.model.name.setTextAndPlaceCursorAtEnd("Ewa's")

            form.model.save()

            assertFalse(form.repository.calls.any { it.startsWith("addPlace") })
        }

    @Test
    fun savesTheTrimmedNameAtThePinWithTheRadius() =
        runTest {
            val form = form()
            form.model.name.setTextAndPlaceCursorAtEnd("  Ewa's  ")
            form.model.onCentreChange(pin)
            form.model.onRadiusChange(304f)

            form.model.save()

            assertEquals("addPlace ${PlaceDraft("Ewa's", pin, 300)}", form.repository.calls.last())
            assertEquals(listOf<PlaceFormNotice>(PlaceFormNotice.Saved("p1")), form.notices)
        }

    @Test
    fun aSecondTapWhileSavingAddsThePlaceOnce() =
        runTest {
            val form = form()
            form.model.name.setTextAndPlaceCursorAtEnd("Ewa's")
            form.model.onCentreChange(pin)

            form.model.save()
            form.model.save()

            assertEquals(1, form.repository.calls.count { it.startsWith("addPlace") })
            assertTrue(form.state.saving)
        }

    @Test
    fun theRadiusStaysWithin50MetresAnd1Kilometre() {
        assertEquals(50, radiusOf(12f))
        assertEquals(1000, radiusOf(1400f))
        assertEquals(160, radiusOf(157f))
    }

    @Test
    fun aRefusedSaveSaysSoAndKeepsTheForm() =
        runTest {
            val form = form()
            form.repository.failure = IllegalStateException("offline")
            form.model.name.setTextAndPlaceCursorAtEnd("Ewa's")
            form.model.onCentreChange(pin)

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

            form.model.onRadiusChange(300f)
            form.model.save()

            assertEquals(
                "changePlace p-school ${PlaceDraft("School", LocationStates.school.centre, 300, PlaceIcon.School)}",
                form.repository.calls.last(),
            )
            assertEquals(listOf<PlaceFormNotice>(PlaceFormNotice.Saved(LocationStates.SCHOOL_ID)), form.notices)
        }

    /** Until the map gives the camera's spot, an edited place keeps its own pin, and Save is on. */
    @Test
    fun anEditedPlaceKeepsItsPinUntilTheMapMoves() =
        runTest {
            val form = form(LocationStates.SCHOOL_ID)

            assertTrue(form.state.canSave(form.model.name.text))
            form.model.save()
            assertEquals(
                "changePlace p-school ${PlaceDraft("School", LocationStates.school.centre, 150, PlaceIcon.School)}",
                form.repository.calls.last(),
            )
        }

    @Test
    fun anEditedPlaceDeletedMeanwhileIsGone() =
        runTest {
            val form = form("p-gone")

            assertEquals(LoadState.Content(null, LocationStates.LOADED_AT), form.state.place)
            assertFalse(form.state.ready)
        }
}
