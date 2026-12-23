package com.nothomealone.calendar

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.auth.MemberRole
import com.nothomealone.calendar.data.EventScope
import com.nothomealone.calendar.ui.event.EventFormRequest
import com.nothomealone.calendar.ui.event.scopeRowTag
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
import kotlin.test.assertNull

/** An event's panel over the calendar: what each member may do with it, deleting and closing it. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class EventPanelsTest {
    @BeforeTest
    fun setMain() {
        // The view models' changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun test(
        host: EventPanelHost,
        block: ComposeUiTest.(EventPanelHost) -> Unit,
    ) = runDesktopComposeUiTest(width = 360, height = 1000) {
        show(host)
        block(host)
    }

    @Test
    fun editOpensTheFormAndBackFromItReturnsToTheEvent() =
        test(EventPanelHost()) { host ->
            onNode(hasText("Edit the event")).performClick()
            waitForIdle()

            assertEquals(EventFormRequest.Edit(host.event), host.state.form)
            host.state.closeForm()
            assertEquals(host.event.id, host.state.opened?.eventId)
        }

    @Test
    fun anEventOfAnotherYearSaysItsYear() {
        val past = CalendarFixture.birthday.copy(start = "2024-12-28", end = "2024-12-28")
        test(EventPanelHost(event = past)) { onNode(hasText("28 December 2024", substring = true)).assertExists() }
    }

    @Test
    fun withoutEditThereAreOnlyComments() =
        test(EventPanelHost(permissions = CalendarFixture.viewer)) {
            onNode(hasText("Edit the event")).assertDoesNotExist()
            onNode(hasContentDescription("More options")).assertDoesNotExist()
            onNode(hasText("Comments")).performClick()
            waitFor(hasText("Swimming · none yet"))
        }

    @Test
    fun aChildWithEditMayNotDeleteAnothersEvent() =
        test(EventPanelHost(permissions = CalendarFixture.editor.copy(memberId = "m2", role = MemberRole.Child))) {
            onNode(hasText("Edit the event")).assertExists()
            // Nothing else may be done either, so there are no options.
            onNode(hasContentDescription("More options")).assertDoesNotExist()
        }

    @Test
    fun aRepeatingEventIsDeletedForTheScopePicked() =
        test(EventPanelHost()) { host ->
            openEventOptions()
            onNode(hasTestTag("event-delete")).performClick()
            waitFor(hasText("Delete which ones?"))
            onNode(hasTestTag(scopeRowTag(EventScope.Following))).performClick()
            onNode(hasText("Delete the event")).performClick()
            waitUntil(timeoutMillis = 5_000) { host.closed == 1 }

            assertEquals(
                listOf(FakeCalendarRepository.Delete("swimming", EventScope.Following, "2026-12-22T16:30")),
                host.repository.deletes,
            )
            assertEquals(listOf("Swimming"), host.deleted)
            assertNull(host.state.opened)
        }

    @Test
    fun aDeleteThatFailsSaysSoAndKeepsTheQuestion() =
        test(EventPanelHost(event = CalendarFixture.dentist)) { host ->
            host.repository.failure = IllegalStateException("offline")
            openEventOptions()
            onNode(hasTestTag("event-delete")).performClick()
            waitFor(hasText("Delete Dentist?"))
            onNode(hasText("Delete the event")).performClick()

            waitFor(hasText("That didn't work. Try again."))
            onNode(hasText("Delete Dentist?")).assertExists()
            assertEquals(0, host.closed)
        }

    @Test
    fun closingGoesBackOneLayerAtATime() =
        test(EventPanelHost()) { host ->
            openEventOptions()
            onNode(hasTestTag("event-delete")).performClick()
            waitFor(hasText("Delete which ones?"))

            onNodeWithContentDescription("Close").performClick()
            waitFor(hasTestTag("event-delete"))
            onNodeWithContentDescription("Close").performClick()
            waitFor(hasTestTag("event-reminders"))
            assertEquals(0, host.closed)

            // The event's own row has its options where the cross was; Back closes it, as a deep link's screen hears.
            onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.Dismiss))
                .performSemanticsAction(SemanticsActions.Dismiss)
            waitForIdle()
            assertEquals(1, host.closed)
        }
}
