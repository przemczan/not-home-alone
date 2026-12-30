package com.nothomealone.location.reminders

import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import com.nothomealone.data.api.FieldChange
import com.nothomealone.links.ResolvedLink
import com.nothomealone.links.StoredLink
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.LocationSwitch
import com.nothomealone.location.data.OwnLocationBlock
import com.nothomealone.location.data.OwnLocationForReminders
import com.nothomealone.location.data.PlaceIcon
import com.nothomealone.location.data.PlaceName
import com.nothomealone.location.data.ReminderChanges
import com.nothomealone.location.data.ReminderGroup
import com.nothomealone.location.data.ReminderNotWorking
import com.nothomealone.location.data.ReminderPlace
import com.nothomealone.location.data.ReminderProblem
import com.nothomealone.location.data.ReminderRepeat
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.phone.SendingWithoutSharing
import com.nothomealone.location.setup.FakePhoneSetup
import com.nothomealone.location.setup.PhoneReadiness
import com.nothomealone.location.turnon.TurnOnFor
import com.nothomealone.modules.ActionItem
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.hours
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Instant

@OptIn(ExperimentalCoroutinesApi::class)
class ReminderFormTest {
    private val atHome = PlaceName.AtPlace("Home", LocationStates.HOME_ID)
    private val annaAtHome = LocationStates.onMap(LocationStates.anna, 5.minutes, atHome, battery = null, isYou = true)
    private val olaAtHome = LocationStates.onMap(LocationStates.ola, 5.minutes, atHome, battery = null)
    private val family =
        ReminderFamily(
            meId = LocationStates.anna.id,
            canEdit = true,
            places = LocationStates.places,
            onMap = listOf(annaAtHome, olaAtHome),
            members = LocationStates.family,
            yourLocation = annasLocation(),
        )
    private val home = ReminderPlace.Saved(LocationStates.HOME_ID)

    @Test
    fun sendsOnlyWhatChanged() {
        val linked = buyMilk.copy(link = ResolvedLink.NotAvailable("tasks"))
        val form = ReminderForm(linked)
        assertEquals(ReminderChanges(), form.changes(linked))

        form.text.setTextAndPlaceCursorAtEnd("Buy bread ")
        form.removeLink()

        assertEquals(ReminderChanges(text = "Buy bread", link = FieldChange(null)), form.changes(linked))
    }

    @Test
    fun anItemsReminderStartsWithItsTitleAndLink() {
        val link = StoredLink("tasks", "t1")
        val form = ReminderForm(item = ActionItem(link, "Take the parcel back"))
        form.place = home

        val draft = assertNotNull(form.draft(family))

        assertEquals("Take the parcel back", draft.text)
        assertEquals(link, draft.link)
        form.removeLink()
        assertNull(form.draft(family)?.link)
    }

    @Test
    fun offersAKindFromTwoPlacesOnAndTheOneChosen() {
        val twoSchools = family.copy(places = LocationStates.places + LocationStates.school.copy(id = "p-2"))
        assertEquals(listOf(OfferedKind(PlaceIcon.School, 2)), ReminderForm().kinds(twoSchools))

        val chosen = ReminderForm(buyMilk.copy(place = ReminderPlace.AnyOfKind(PlaceIcon.Shopping)))
        assertEquals(listOf(OfferedKind(PlaceIcon.Shopping, 0)), chosen.kinds(family))
    }

    @Test
    fun withViewThereIsNoReminderAboutOneself() {
        val viewer = family.copy(canEdit = false)
        val form = ReminderForm(typed = "Ask Ola")
        form.place = home

        assertEquals(listOf(LocationStates.ola), form.candidates(viewer))
        assertFalse(form.check(viewer))
        assertTrue(form.personMissing(viewer))
        assertTrue(form.nobodyToChoose(viewer.copy(onMap = emptyList())))
    }

    @Test
    fun saysSomeoneIsThereOnlyWhileItIsKnown() {
        val form = ReminderForm().apply { place = home }
        assertEquals("Home", form.alreadyAt(family, LocationStates.NOW))
        assertNull(form.alreadyAt(family, LocationStates.NOW + 3.hours))

        form.onMember(LocationStates.ola.id)
        assertEquals("Home", form.alreadyAt(family, LocationStates.NOW))
        val paused = family.copy(onMap = listOf(olaAtHome.copy(sharing = SharingState.Paused)))
        assertNull(form.alreadyAt(paused, LocationStates.NOW))
    }

    @Test
    fun aDeletedPlaceMayStayWhileSomethingElseChanges() {
        val deleted = buyMilk.copy(place = ReminderPlace.Saved("p-gone"))
        assertTrue(ReminderForm(deleted).check(family))

        val new = ReminderForm(typed = "Buy milk").apply { place = ReminderPlace.Saved("p-gone") }
        assertFalse(new.check(family))
    }

    @Test
    fun offersTheOwnLocationOnlyWhereThisPhoneAndTheMemberCan() =
        runTest {
            assertTrue(savedOffers(canSend = true, blockedBy = null))
            assertFalse(savedOffers(canSend = false, blockedBy = null))
            assertFalse(savedOffers(canSend = true, blockedBy = OwnLocationBlock.SharedDevice))
        }

    @Test
    fun oneThatCameIsSetAgainWithWhatChanged() =
        runTest {
            val repository = FakeRemindersRepository()
            val model = model(repository, canSend = true)
            model.open(ReminderForm(buyMilk.copy(group = ReminderGroup.Came)))

            model.onSave(family)

            assertEquals(ReminderSaved(setNow = true), model.saved.first())
            assertEquals(listOf("set again r1"), repository.calls)
            assertNull(model.form)
        }

    @Test
    fun aRefusedSaveKeepsTheFormOpen() =
        runTest {
            val refusal = IllegalStateException("offline")
            val model = model(FakeRemindersRepository().apply { failure = refusal }, canSend = true)
            model.open(ReminderForm(typed = "Buy milk").apply { place = home })

            model.onSave(family)

            assertEquals<Exception?>(refusal, model.form?.failure)
            assertEquals(false, model.form?.saving)
        }

    @Test
    fun whileTheSwitchIsOffItIsSavedThenAskedOnce() =
        runTest {
            val off = family.copy(yourLocation = annaOff)
            val repository = waiting(until = null)
            val question = ReminderNext.TurnOn(TurnOnFor.Reminder("Buy milk"))

            assertEquals(question, nextAfterSaving(repository, off, aboutAnna()))
            assertEquals(listOf("add Buy milk"), repository.calls)
            val alreadyWaiting = buyMilk.copy(notWorking = repository.answersNotWorking)
            assertNull(nextAfterSaving(repository, off, ReminderForm(alreadyWaiting).apply { repeat = ReminderRepeat.EveryTime }))
        }

    @Test
    fun duringAPauseItIsAskedOnlyByTurnOnNow() =
        runTest {
            val paused = family.copy(yourLocation = annaPaused)
            val repository = waiting(until = annaPaused.pausedUntil)

            assertNull(nextAfterSaving(repository, paused, aboutAnna()))
            assertEquals(
                ReminderNext.TurnOn(TurnOnFor.Reminder("Buy milk")),
                nextAfterSaving(repository, paused, aboutAnna(), turnOnNow = true),
            )
        }

    @Test
    fun whileTheSwitchIsOnOnlyAPhoneThatDoesNotAllowLocationAsksForMore() =
        runTest {
            val on = family.copy(yourLocation = annasLocation(LocationStates.annasSharing.copy(location = LocationSwitch.On)))

            assertNull(nextAfterSaving(FakeRemindersRepository(), on, aboutAnna()))
            assertEquals(
                ReminderNext.AllowLocation,
                nextAfterSaving(FakeRemindersRepository(), on, aboutAnna(), phone = PhoneReadiness(location = false)),
            )
        }

    @Test
    fun aSharedDeviceNeverAsksToTurnLocationOn() =
        runTest {
            val repository = waiting(until = null, blockedBy = OwnLocationBlock.SharedDevice)

            assertNull(nextAfterSaving(repository, family.copy(yourLocation = annaOff), aboutAnna()))
        }

    private fun aboutAnna() = ReminderForm(typed = "Buy milk").apply { place = home }

    /** What the server answers while Anna's location is off, or paused [until] then. */
    private fun waiting(
        until: Instant?,
        blockedBy: OwnLocationBlock? = null,
    ) = FakeRemindersRepository(ownLocation = OwnLocationForReminders(on = false, blockedBy = blockedBy)).apply {
        answersNotWorking = ReminderNotWorking(ReminderProblem.OwnLocationNotUsed, pausedUntil = until)
    }

    private suspend fun TestScope.nextAfterSaving(
        repository: FakeRemindersRepository,
        family: ReminderFamily,
        form: ReminderForm,
        phone: PhoneReadiness = PhoneReadiness(),
        turnOnNow: Boolean = false,
    ): ReminderNext? {
        val model = model(repository, phone = phone)
        model.open(form)
        model.onSave(family, turnOnNow)
        return model.saved.first().next
    }

    private suspend fun TestScope.savedOffers(
        canSend: Boolean,
        blockedBy: OwnLocationBlock?,
    ): Boolean {
        val repository = FakeRemindersRepository(ownLocation = OwnLocationForReminders(on = false, blockedBy = blockedBy))
        repository.answersNotWorking = ReminderNotWorking(ReminderProblem.OwnLocationNotUsed, pausedUntil = null)
        val model = model(repository, canSend)
        model.open(ReminderForm(typed = "Buy milk").apply { place = home })
        model.onSave(family)
        return model.saved.first().next == ReminderNext.OfferOwnLocation
    }

    private fun TestScope.model(
        repository: FakeRemindersRepository,
        canSend: Boolean = true,
        phone: PhoneReadiness = PhoneReadiness(),
    ) = ReminderFormModel(
        repository,
        SendingWithoutSharing(canSend),
        FakePhoneSetup(phone),
        TestScope(UnconfinedTestDispatcher(testScheduler)),
    )
}
