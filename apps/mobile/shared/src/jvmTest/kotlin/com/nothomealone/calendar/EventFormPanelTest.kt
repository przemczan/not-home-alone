package com.nothomealone.calendar

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.EventFormError
import com.nothomealone.calendar.data.EventScope
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.ui.event.EventFormRequest
import com.nothomealone.calendar.ui.event.scopeRowTag
import com.nothomealone.calendar.view.NewEventStart
import com.nothomealone.data.api.FieldChange
import com.nothomealone.links.ResolvedLink
import com.nothomealone.links.StoredLink
import com.nothomealone.modules.PlacePickerSlot
import com.nothomealone.repeat.Repeat
import com.nothomealone.repeat.RepeatEnd
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The event form and its pickers in the calendar's dock, over the fake repository. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class EventFormPanelTest {
    private val title = hasTestTag("event-form-title")
    private val save = hasTestTag("event-form-save")

    @BeforeTest
    fun setMain() {
        // The view models' changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** The form open on [request], tall enough that nothing scrolls. */
    private fun test(
        request: EventFormRequest = EventFormRequest.New(),
        placePicker: PlacePickerSlot? = null,
        block: ComposeUiTest.(EventPanelHost) -> Unit,
    ) = runDesktopComposeUiTest(width = 400, height = 1600) {
        val event = (request as? EventFormRequest.Edit)?.event ?: CalendarFixture.swimming
        val host = EventPanelHost(event = event, form = request, placePicker = placePicker)
        show(host)
        block(host)
    }

    private fun ComposeUiTest.tap(node: SemanticsMatcher) {
        waitFor(node)
        onNode(node).performClick()
        waitForIdle()
    }

    private fun ComposeUiTest.saveAndWait(host: EventPanelHost) {
        tap(save)
        waitUntil(timeoutMillis = 5_000) { host.saved.size == 1 }
    }

    @Test
    fun aNewEventStartsOnItsNameAndIsMadeWithTheDefaults() =
        test { host ->
            onNode(title).assertIsFocused()
            tap(save)
            waitFor(hasText("Give the event a title."))
            assertTrue(host.repository.created.isEmpty())

            onNode(title).performTextInput("Ice skating")
            tap(hasText("Anna"))
            // Taking part, she gets her default, which she adds a day before to.
            onNode(hasText("1 hour before")).assertIsOn()
            tap(hasText("1 day before"))
            saveAndWait(host)

            val created = host.repository.created.single()
            assertEquals("Ice skating", created.title)
            // The next whole hour in Warsaw after 12:00.
            assertEquals("2026-12-21T13:00" to "2026-12-21T14:00", created.start to created.end)
            assertEquals(listOf("m1"), created.participantIds)
            assertEquals(
                listOf(ReminderChoice.Timed(60), ReminderChoice.Timed(1440)),
                host.repository.reminderWrites
                    .single()
                    .choices,
            )
            assertEquals("new-event", host.state.opened?.eventId)
        }

    @Test
    fun movingTheStartKeepsTheLengthAndWhatWasTyped() =
        test { host ->
            onNode(title).performTextInput("Ice skating")
            tap(hasText("Description"))
            onNode(hasSetTextAction() and hasContentDescription("Description")).performTextInput("Bring gloves")
            tap(hasTestTag("event-form-starts"))
            tap(hasTestTag("date-2026-12-23"))
            tap(hasText("17:00"))
            tap(hasText("Set Wed 23 Dec at 17:00"))

            onNode(title and hasText("Ice skating")).assertExists()
            onNode(hasText("Bring gloves")).assertExists()
            saveAndWait(host)
            val created = host.repository.created.single()
            assertEquals("2026-12-23T17:00" to "2026-12-23T18:00", created.start to created.end)
            assertEquals("Bring gloves", created.description)
        }

    @Test
    fun closingWithChangesAsksAndAPickerDoesNot() =
        test { host ->
            onNode(title).performTextInput("Ice skating")
            tap(hasTestTag("event-form-starts"))
            tap(hasTestTag("date-2026-12-23"))
            tap(hasContentDescription("Close"))
            waitFor(title)
            tap(hasContentDescription("Close"))
            waitFor(hasText("Discard your changes?"))
            tap(hasText("Discard the changes"))

            assertNull(host.state.form)
            assertEquals(1, host.closed)
            assertTrue(host.repository.created.isEmpty())
        }

    @Test
    fun aChangeOfARepeatingEventAsksWhichOnes() =
        test(EventFormRequest.Edit(CalendarFixture.swimming)) { host ->
            onNode(title).performTextReplacement("Swimming lesson")
            tap(save)
            waitFor(hasText("Change which ones?"))
            // Back from the question the form is as it was left.
            tap(hasContentDescription("Close"))
            tap(save)
            tap(hasTestTag(scopeRowTag(EventScope.Following)))
            tap(hasText("Save the change"))
            waitUntil(timeoutMillis = 5_000) { host.saved.size == 1 }

            val change = host.repository.changes.single()
            assertEquals(EventScope.Following to "2026-12-22T16:30", change.scope to change.occurrence)
            assertEquals("Swimming lesson", change.changes.title)
        }

    @Test
    fun aRepeatStaysOnTheDayTheEventStartsAndEndsAfterSomeTimes() =
        test { host ->
            onNode(title).performTextInput("Judo")
            tap(hasText("Repeat"))
            tap(hasContentDescription("Thursday"))
            // Monday is the day it starts, so it stays.
            tap(hasContentDescription("Monday"))
            tap(hasContentDescription(", more", substring = true))
            tap(hasText("After a number of times"))
            tap(hasTestTag("repeat-set"))
            onNode(hasText("Every 2 weeks on Mon, Thu, 10 times")).assertExists()
            saveAndWait(host)

            assertEquals(
                Repeat.Weekly(2, setOf(DayOfWeek.MONDAY, DayOfWeek.THURSDAY), RepeatEnd.After(10)),
                host.repository.created
                    .single()
                    .repeat,
            )
        }

    @Test
    fun anotherTimeZoneIsFoundByItsCity() =
        test { host ->
            onNode(title).performTextInput("Call")
            tap(hasText("Time zone"))
            onNode(hasSetTextAction()).performTextInput("new york")
            tap(hasText("New York"))
            onNode(hasTestTag("event-form-time-zone") and hasText("America/New_York")).assertExists()
            saveAndWait(host)

            assertEquals(
                "America/New_York",
                host.repository.created
                    .single()
                    .timeZone,
            )
        }

    @Test
    fun whereThePhoneShowsAnotherZoneTheFormSaysWhichItsTimesAreIn() =
        runDesktopComposeUiTest(width = 400, height = 1600) {
            show(EventPanelHost(form = EventFormRequest.New(), shownZone = TimeZone.of("America/New_York")))

            onNode(hasTestTag("event-form-time-zone") and hasText("Europe/Warsaw")).assertExists()
        }

    @Test
    fun aPlaceIsPickedAsALinkOrKeptAsWritten() =
        test(placePicker = TestPlaces) { host ->
            onNode(title).performTextInput("Swimming")
            tap(hasText("Place"))
            tap(hasText("Aquapark"))
            tap(hasTestTag("event-form-place") and hasText("Aquapark"))
            onNode(hasSetTextAction()).performTextInput("aqua")
            waitForIdle()
            onNode(hasText("School")).assertDoesNotExist()
            tap(hasTestTag("place-as-written") and hasText("Use “aqua” as written"))
            saveAndWait(host)

            val created = host.repository.created.single()
            assertEquals("aqua" to null, created.place to created.placeLink)
        }

    @Test
    fun aPlaceTheMemberCantOpenIsTakenAway() =
        test(EventFormRequest.Edit(CalendarFixture.dentist.copy(place = "", placeLink = ResolvedLink.NotAvailable("location")))) { host ->
            tap(hasTestTag("event-form-place") and hasText("Not available"))
            tap(hasTestTag("place-remove"))
            saveAndWait(host)

            assertEquals(
                FieldChange<StoredLink>(null),
                host.repository.changes
                    .single()
                    .changes.placeLink,
            )
        }

    @Test
    fun aNewBirthdayAsksOnlyItsNameDateAndYearOfBirth() =
        test(EventFormRequest.New(category = EventCategory.Birthday, title = "Babcia's birthday")) { host ->
            onNode(hasTestTag("event-form-all-day")).assertDoesNotExist()
            val year = hasTestTag("event-form-birth-year")
            onNode(year).performScrollTo().performTextInput("1850")
            waitFor(hasText("The year of birth must be from 1900 to the year the birthday starts."))
            onNode(year).performTextReplacement("1950")
            saveAndWait(host)

            val created = host.repository.created.single()
            assertEquals(1950, created.birthYear)
            assertEquals("Babcia's birthday", created.title)
            assertTrue(created.allDay)
            assertTrue(created.repeat is Repeat.Yearly)
        }

    @Test
    fun aRefusalShowsOnItsFieldAndAFailureOverTheDock() =
        test { host ->
            onNode(title).performTextInput("Ice skating")
            host.repository.failNextSave(EventFormError.ParticipantNotAllowed)
            tap(save)
            waitFor(hasText("One of the members chosen can't take part in this event."))

            host.repository.failure = IllegalStateException("offline")
            tap(save)
            waitFor(hasText("The event couldn't be saved. Try again."))
            onNode(title and hasText("Ice skating")).assertExists()
        }

    @Test
    fun aTitleTheMemberDidNotTypeAsksOnlyOnceSomethingChanged() {
        val request = EventFormRequest.New(NewEventStart.AllDay(LocalDate(2026, 12, 27)), title = "Film night?", titleTyped = false)
        test(request) { host ->
            tap(hasContentDescription("Close"))
            waitUntil(timeoutMillis = 5_000) { host.closed == 1 }
        }
        test(request) { host ->
            onNode(title).performTextInput("At ours: ")
            tap(hasContentDescription("Close"))
            waitFor(hasText("Discard your changes?"))
            assertEquals(0, host.closed)
        }
    }
}
