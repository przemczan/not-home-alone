package com.nothomealone.location.places

import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.FakeConnectionsChoiceRepository
import com.nothomealone.location.FakeLocationRepository
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.AddressKind
import com.nothomealone.location.data.ConnectionsChoice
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
        me: SignedInMember = LocationStates.annaSignedIn,
        startsTicked: Boolean = false,
        choice: ConnectionsChoice? = null,
    ): Form {
        val session = MutableStateFlow<SessionState>(SessionState.SignedIn(testServer, me, Family("Nowakowie")))
        val model = PlaceFormViewModel(placeId, repository, FakeConnectionsChoiceRepository(choice), session, from, startsTicked)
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

    private fun FakeLocationRepository.saves() = calls.map { it.substringBefore(" Place") }

    /** So members who let connections know aren't also told that the place moved. */
    @Test
    fun anUntickGoesBeforeTheOtherChangesAndATickAfterThem() =
        runTest {
            val home = LocationStates.HOME_ID
            val unticking = form(home, FakeLocationRepository(places = LocationStates.placesTicked(home)))
            unticking.model.onSpotPicked(pin)
            assertEquals(TickNews.Moved, unticking.state.tickNews)
            unticking.model.onTickChange(false)
            assertEquals(TickNews.Unticked, unticking.state.tickNews)
            unticking.model.save()
            assertEquals(listOf("setConnectionsMayKnow p-home false", "changePlace p-home"), unticking.repository.saves())

            // Chosen for connections, so the switch starts on.
            val ticking = form(home, FakeLocationRepository(places = LocationStates.placesTicked()), startsTicked = true)
            assertEquals(TickNews.Ticked, ticking.state.tickNews)
            ticking.model.save()
            assertEquals(listOf("changePlace p-home", "setConnectionsMayKnow p-home true"), ticking.repository.saves())
            assertEquals(listOf<PlaceFormNotice>(PlaceFormNotice.Saved(home)), ticking.notices)
        }

    /** An edited place's form stays to try again; a new place is added by then, so it opens and says so. */
    @Test
    fun aTickThatCouldntBeSavedSaysSo() =
        runTest {
            val repository = FakeLocationRepository(places = LocationStates.placesTicked())
            repository.tickFailure = IllegalStateException("offline")
            val edited = form(LocationStates.HOME_ID, repository)
            edited.model.onRadiusStep(larger = true)
            edited.model.onTickChange(true)
            edited.model.save()
            assertEquals(listOf<PlaceFormNotice>(PlaceFormNotice.TickFailed), edited.notices)
            assertFalse(edited.state.saving)
            edited.model.onTickChange(false)
            assertFalse(edited.state.hasChanges("Home"))

            val new = form(repository = repository)
            new.model.name.setTextAndPlaceCursorAtEnd("Lipowa 12")
            new.model.onSpotPicked(pin)
            new.model.onTickChange(true)
            new.model.save()
            assertEquals(listOf<PlaceFormNotice>(PlaceFormNotice.Saved("p1", notTicked = true)), new.notices)
        }

    @Test
    fun anUntickThatCouldntBeSavedChangesNothingElse() =
        runTest {
            val repository = FakeLocationRepository(places = LocationStates.placesTicked(LocationStates.HOME_ID))
            repository.tickFailure = IllegalStateException("offline")
            val form = form(LocationStates.HOME_ID, repository)
            form.model.onTickChange(false)
            form.model.save()

            assertEquals(listOf<PlaceFormNotice>(PlaceFormNotice.TickFailed), form.notices)
            assertFalse(repository.calls.any { it.startsWith("changePlace") })
        }

    /** A family's first place can't show that the server knows ticks, but the choice about them does. */
    @Test
    fun theTickIsForParentsOnAServerThatKnowsIt() =
        runTest {
            val knows = FakeLocationRepository(places = LocationStates.placesTicked())
            val noPlaceYet = FakeLocationRepository(places = emptyList())

            assertEquals(ConnectionsTick(ticked = false), form(repository = knows).state.tick)
            assertEquals(ConnectionsTick(ticked = false), form(repository = noPlaceYet, choice = LocationStates.annaKnown).state.tick)
            assertNull(form(repository = knows, me = LocationStates.olaSignedIn).state.tick)
            assertNull(form().state.tick)
        }
}
