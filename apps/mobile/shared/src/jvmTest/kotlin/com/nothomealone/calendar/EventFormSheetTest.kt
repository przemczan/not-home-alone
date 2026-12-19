package com.nothomealone.calendar

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.EventFormError
import com.nothomealone.calendar.data.EventScope
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.ui.event.EventFormRequest
import com.nothomealone.calendar.ui.event.EventFormSheet
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** The event form's own behaviour (design 10.7 and 10.8), on its view model over the fake repository. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class EventFormSheetTest {
    private val saved = mutableListOf<CalendarEvent>()
    private var dismissed = 0

    @BeforeTest
    fun setMain() {
        // The view model's changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** The form open on [request] over [repository], tall enough that nothing scrolls. */
    private fun test(
        request: EventFormRequest,
        repository: FakeCalendarRepository = CalendarFixture.repository(),
        block: ComposeUiTest.(FakeCalendarRepository) -> Unit,
    ) = runDesktopComposeUiTest(width = 360, height = 2000) {
        val viewModel = CalendarFixture.formViewModel(request, repository)
        setContent {
            NhaTheme {
                Box(modifier = Modifier.fillMaxSize()) {
                    EventFormSheet(request = request, onDismiss = { dismissed++ }, onSaved = { saved += it }, viewModel = viewModel)
                }
            }
        }
        waitFor(hasTestTag("event-form-save"))
        waitForIdle()
        block(repository)
    }

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    private fun option(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.RadioButton)

    private val closeButton = hasContentDescription("Close") and hasRole(Role.Button)

    private val title = hasSetTextAction() and hasContentDescription("Title")

    @Test
    fun closingWithTypedChangesAsksAndKeepsOrDiscardsThem() =
        test(EventFormRequest.New()) {
            onNode(title).performTextInput("Ice skating")
            waitForIdle()

            // Back and Escape take the same path; on the desktop Back is Escape. The first closes the keyboard.
            repeat(2) { onNode(hasText("New event")).performKeyInput { pressKey(Key.Escape) } }
            waitFor(hasText("Discard your changes?"))
            onNode(button("Keep editing")).performClick()
            waitForIdle()
            onNode(hasText("Discard your changes?")).assertDoesNotExist()
            onNode(title and hasText("Ice skating")).assertExists()
            assertEquals(0, dismissed)

            onNode(closeButton).performClick()
            waitFor(hasText("Discard your changes?"))
            onNode(button("Discard")).performClick()
            waitUntil(timeoutMillis = 5_000) { dismissed == 1 }
            assertTrue(saved.isEmpty())
        }

    @Test
    fun closingWithNothingTypedDoesNotAsk() =
        test(EventFormRequest.New()) {
            onNode(closeButton).performClick()

            waitUntil(timeoutMillis = 5_000) { dismissed == 1 }
            onNode(hasText("Discard your changes?")).assertDoesNotExist()
        }

    @Test
    fun savingARepeatingEventAsksItsScopeThisEventFirst() =
        test(EventFormRequest.Edit(CalendarFixture.swimming)) { repository ->
            onNode(title).performTextReplacement("Swimming lesson")
            onNode(hasTestTag("event-form-save")).performClick()

            waitFor(hasText("Change a repeating event?"))
            onNode(option("This event")).assertIsSelected()
            onNode(option("This and following")).assertIsNotSelected()
            onNode(option("This and following")).performClick()
            onNode(button("Save changes") and !hasTestTag("event-form-save")).performClick()

            waitUntil(timeoutMillis = 5_000) { dismissed == 1 }
            val change = repository.changes.single()
            assertEquals("swimming", change.eventId)
            assertEquals(EventScope.Following, change.scope)
            assertEquals("2026-12-22T16:30", change.occurrence)
            assertEquals("Swimming lesson", change.changes.title)
            assertEquals(listOf("Swimming lesson"), saved.map { it.title })
        }

    @Test
    fun cancellingTheScopeSavesNothing() =
        test(EventFormRequest.Edit(CalendarFixture.swimming)) { repository ->
            onNode(title).performTextReplacement("Swimming lesson")
            onNode(hasTestTag("event-form-save")).performClick()
            waitFor(hasText("Change a repeating event?"))

            onNode(button("Cancel")).performClick()
            waitForIdle()

            onNode(hasText("Change a repeating event?")).assertDoesNotExist()
            assertTrue(repository.changes.isEmpty())
            assertEquals(0, dismissed)
        }

    @Test
    fun theServersRefusalShowsOnItsField() =
        test(EventFormRequest.New()) { repository ->
            repository.failNextSave(EventFormError.ParticipantNotAllowed)
            onNode(title).performTextInput("Ice skating")
            onNode(hasText("Ola") and hasRole(Role.Checkbox)).performClick()
            onNode(hasTestTag("event-form-save")).performClick()

            waitFor(hasText("One of the members chosen can't take part in this event."))
            assertTrue(saved.isEmpty())
            assertEquals(0, dismissed)
        }

    @Test
    fun saveWithNoTitleAsksForOne() =
        test(EventFormRequest.New()) { repository ->
            onNode(hasTestTag("event-form-save")).performClick()

            waitFor(hasText("Give the event a title."))
            assertTrue(repository.created.isEmpty())
        }

    @Test
    fun aNewEventIsMadeAndTheFormCloses() =
        test(EventFormRequest.New()) { repository ->
            onNode(title).performTextInput("Ice skating")
            onNode(hasText("Jan") and hasRole(Role.Checkbox)).performClick()
            onNode(hasTestTag("event-form-save")).performClick()

            waitUntil(timeoutMillis = 5_000) { dismissed == 1 }
            val created = repository.created.single()
            assertEquals("Ice skating", created.title)
            assertEquals(listOf("m3"), created.participantIds)
            // The next whole hour in Warsaw after 12:00.
            assertEquals("2026-12-21T13:00", created.start)
            assertEquals(listOf("Ice skating"), saved.map { it.title })
        }

    private fun chip(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Checkbox)

    private val remindersField = hasContentDescription("My reminders") and hasRole(Role.Button)

    @Test
    fun theRemindersChosenOnANewEventAreSetAsTheMembersOwnOnIt() =
        test(EventFormRequest.New()) { repository ->
            onNode(title).performTextInput("Ice skating")
            onNode(remindersField and hasText("None")).assertExists()
            // Taking part, Anna gets her default for a timed event, which the field starts from.
            onNode(chip("Anna")).performClick()
            waitForIdle()
            onNode(remindersField and hasText("1 hour before")).performClick()
            waitFor(chip("10 minutes before"))
            onNode(chip("1 hour before")).assertIsOn()
            onNode(chip("5 minutes before")).assertIsOff()
            onNode(chip("10 minutes before")).performClick()
            onNode(button("Done")).performClick()
            waitFor(remindersField and hasText("1 hour before, 10 minutes before"))
            onNode(hasTestTag("event-form-save")).performClick()

            waitUntil(timeoutMillis = 5_000) { dismissed == 1 }
            assertEquals(1, repository.created.size)
            val write = repository.reminderWrites.single()
            assertEquals("new-event", write.eventId)
            assertEquals(listOf(ReminderChoice.Timed(60), ReminderChoice.Timed(10)), write.choices)
        }

    @Test
    fun remindersLeftAsTheDefaultAreNotSet() =
        test(EventFormRequest.New()) { repository ->
            onNode(title).performTextInput("Ice skating")
            onNode(chip("Anna")).performClick()
            waitForIdle()
            onNode(remindersField).performClick()
            waitFor(chip("10 minutes before"))
            // Chosen, then taken out again: back to the default.
            onNode(chip("10 minutes before")).performClick()
            onNode(chip("10 minutes before")).performClick()
            onNode(button("Done")).performClick()
            onNode(hasTestTag("event-form-save")).performClick()

            waitUntil(timeoutMillis = 5_000) { dismissed == 1 }
            assertEquals(1, repository.created.size)
            assertTrue(repository.reminderWrites.isEmpty())
        }
}
