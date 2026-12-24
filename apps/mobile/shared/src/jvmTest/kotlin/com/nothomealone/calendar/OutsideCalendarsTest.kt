package com.nothomealone.calendar

import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.getValue
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.auth.MemberRole
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.OutsideCalendar
import com.nothomealone.calendar.data.OutsideCalendarError
import com.nothomealone.calendar.data.OutsideCalendarException
import com.nothomealone.calendar.data.OutsideCalendarOwner
import com.nothomealone.calendar.data.OutsideCalendarRefusal
import com.nothomealone.calendar.data.outsideCalendar
import com.nothomealone.calendar.ui.outside.OutsideCalendarForm
import com.nothomealone.calendar.ui.outside.OutsideCalendarFormKind
import com.nothomealone.calendar.ui.outside.OutsideCalendarFormProblem
import com.nothomealone.calendar.ui.outside.OutsideCalendarsContent
import com.nothomealone.calendar.ui.outside.OutsideCalendarsNotice
import com.nothomealone.calendar.ui.outside.OutsideCalendarsPanel
import com.nothomealone.calendar.ui.outside.OutsideCalendarsViewModel
import com.nothomealone.calendar.ui.outside.noticeText
import com.nothomealone.calendar.ui.outside.panelActions
import com.nothomealone.calendar.ui.outside.unusedColour
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.modules.ModulePermission
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.profile.memberColours
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.waitFor
import io.ktor.http.Headers
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.flowOf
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
import kotlin.time.Instant

/** The outside calendars: what each change sends and says, that a link is gone once sent or closed, and who sees which action. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class OutsideCalendarsTest {
    private val link = "https://school.example/secret.ics"
    private val repository = FakeCalendarRepository()
    private val notices = mutableListOf<OutsideCalendarsNotice>()

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun has(vararg calendars: OutsideCalendar) {
        repository.outsideCalendarsState.value = LoadState.Content(calendars.toList(), FakeCalendarRepository.LOADED_AT)
    }

    private fun viewModel(
        permissions: CalendarPermissions = CalendarFixture.editor,
        opened: String? = null,
    ) = OutsideCalendarsViewModel(opened, repository, flowOf(permissions), OfflineState(JvmNetworkMonitor()), AppScope())

    /** The model with its state and notices collected, as the screen collects them. */
    private fun TestScope.model(opened: String? = null): OutsideCalendarsViewModel {
        val model = viewModel(opened = opened)
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.notices.collect { notices += it } }
        return model
    }

    private fun OutsideCalendarsViewModel.fillNewForm(): OutsideCalendarForm {
        onOpenForm(OutsideCalendarFormKind.Add)
        val form = assertIs<OutsideCalendarsPanel.Form>(uiState.value.open).form
        form.name.setTextAndPlaceCursorAtEnd("School")
        form.link.setTextAndPlaceCursorAtEnd(" $link ")
        form.colour = "pink"
        form.private = true
        return form
    }

    private val OutsideCalendarsViewModel.shown: List<OutsideCalendar> get() = (uiState.value.calendars as LoadState.Content).data

    @Test
    fun addingSendsTheFormAndForgetsTheLink() =
        runTest {
            val model = model()
            val form = model.fillNewForm()
            assertFalse(link in model.uiState.value.toString())

            model.onSend()

            assertEquals(listOf("add School pink true"), repository.outsideWrites)
            assertEquals(listOf(link), repository.sentLinks)
            assertEquals("", form.link.text.toString())
            assertNull(model.uiState.value.open)
            assertEquals(listOf<OutsideCalendarsNotice>(OutsideCalendarsNotice.Added("School")), notices)
        }

    @Test
    fun aRefusedLinkStaysInTheFormUntilItCloses() =
        runTest {
            val model = model()
            val form = model.fillNewForm()
            repository.failure = OutsideCalendarException(OutsideCalendarRefusal.LinkNotAllowed)

            model.onSend()

            assertEquals(OutsideCalendarFormProblem.LinkNotAllowed, form.problem)
            assertEquals(link, form.link.text.trim())
            assertTrue(notices.isEmpty())

            model.onClose()

            assertEquals("", form.link.text.toString())
            assertNull(model.uiState.value.open)
        }

    @Test
    fun hidingShowsAtOnceAndGoesBackWhenItFails() =
        runTest {
            val school = outsideCalendar()
            has(school)
            val model = model()

            // The list as the server has it stays behind until it loads again.
            model.onShownChange(school, shown = false)
            assertEquals(listOf("hide school true"), repository.outsideWrites)
            assertTrue(model.shown.single().hidden)

            repository.failure = IllegalStateException("offline")
            model.onShownChange(model.shown.single(), shown = true)
            assertTrue(model.shown.single().hidden)
            assertIs<OutsideCalendarsNotice.WriteFailed>(notices.single())
        }

    @Test
    fun aRefreshSaysWhenItFailedOrWasTooSoon() =
        runTest {
            val school = outsideCalendar()
            has(school)
            val model = model()

            model.onRefreshCalendar(school)
            assertTrue(model.shown.single().refreshing)
            assertTrue(notices.isEmpty())
            has(school.copy(error = OutsideCalendarError.NotFound))
            // Later failures are the server's own refreshes.
            has(school.copy(error = OutsideCalendarError.TimedOut))

            val retryAt = Instant.parse("2026-12-21T11:05:00Z")
            repository.failure = OutsideCalendarException(OutsideCalendarRefusal.RateLimited(retryAt))
            model.onRefreshCalendar(school)

            assertEquals(listOf(OutsideCalendarsNotice.DidNotUpdate("School"), OutsideCalendarsNotice.TooOften(retryAt)), notices)
        }

    @Test
    fun aRefreshTooSoonSaysHowLongToWaitWhenTheServerDid() =
        runTest {
            val at = OutsideCalendarsNotice.TooOften(Instant.parse("2026-12-21T11:05:00Z"))
            assertEquals("Refreshed a moment ago. Try again after 12:05.", noticeText(at, CalendarStates.zone))
            val unknown = OutsideCalendarsNotice.TooOften(retryAt = null)
            assertEquals("Refreshed a moment ago. Try again later.", noticeText(unknown, CalendarStates.zone))
        }

    @Test
    fun aNewCalendarStartsWithAColourNoOtherHas() {
        assertEquals("orange", unusedColour(listOf(outsideCalendar(colour = "red"), outsideCalendar(colour = "yellow"))))
        assertEquals("red", unusedColour(memberColours.map { outsideCalendar(colour = it) }))
    }

    @Test
    fun aCalendarRemovedElsewhereClosesItsPanel() =
        runTest {
            has(outsideCalendar())
            val model = model(opened = "school")
            assertEquals(OutsideCalendarsPanel.Calendar("school"), model.uiState.value.open)

            has()

            assertNull(model.uiState.value.open)
            assertEquals(listOf<OutsideCalendarsNotice>(OutsideCalendarsNotice.Gone), notices)
        }

    @Test
    fun aChangeToACalendarThatIsGoneClosesItsFormAndSaysSoOnce() =
        runTest {
            val school = outsideCalendar()
            has(school)
            val model = model(opened = "school")
            model.onOpenForm(OutsideCalendarFormKind.ReplaceLink(school))
            val form = assertIs<OutsideCalendarsPanel.Form>(model.uiState.value.open).form
            form.link.setTextAndPlaceCursorAtEnd(link)
            repository.failure = ApiProblemException(ApiProblem("/problems/not-found", "Not found", 404), Headers.Empty)

            model.onSend()
            has()

            assertNull(model.uiState.value.open)
            assertEquals("", form.link.text.toString())
            assertEquals(listOf<OutsideCalendarsNotice>(OutsideCalendarsNotice.Gone), notices)
        }

    /** The screen on a real model, as [com.nothomealone.calendar.ui.outside.OutsideCalendarsScreen] wires it. */
    private fun ComposeUiTest.show(model: OutsideCalendarsViewModel) {
        setContent {
            CalendarStates.Host {
                val uiState by model.uiState.collectAsStateWithLifecycle()
                OutsideCalendarsContent(
                    uiState = uiState,
                    actions = panelActions(model),
                    snackbar = rememberSnackbarHostState(),
                    now = CalendarFixture.NOW,
                    timeZone = CalendarStates.zone,
                )
            }
        }
        waitForIdle()
    }

    private fun screen(
        model: OutsideCalendarsViewModel,
        check: ComposeUiTest.() -> Unit,
    ) = runDesktopComposeUiTest(width = 360, height = 1000) {
        show(model)
        check()
    }

    @Test
    fun aClosedFormAsksFirstAndForgetsWhatWasTyped() =
        screen(viewModel()) {
            onNode(hasTestTag("outside-calendars-add")).performClick()
            waitFor(hasText("Who sees it"))
            onNode(hasSetTextAction() and hasContentDescription("iCal link")).performTextInput(link)
            onNode(hasContentDescription("Close")).performClick()
            waitFor(hasText("Discard this calendar?"))
            onNode(hasText("Discard it")).performClick()
            waitForIdle()

            onNode(hasTestTag("outside-calendars-add")).performClick()
            waitFor(hasText("Who sees it"))
            onNode(hasText(link, substring = true), useUnmergedTree = true).assertDoesNotExist()
        }

    @Test
    fun removingAsksFirst() {
        has(outsideCalendar())
        screen(viewModel(opened = "school")) {
            waitFor(hasText("Edit the calendar"))
            onNode(hasContentDescription("More options")).performClick()
            waitFor(hasText("Remove the calendar"))
            onNode(hasText("Share with the family")).assertDoesNotExist()
            onNode(hasText("Remove the calendar")).performClick()
            waitFor(hasText("Remove School?"))
            assertTrue(repository.outsideWrites.isEmpty())
            onNode(hasText("Remove the calendar")).performSemanticsAction(SemanticsActions.OnClick)
            waitForIdle()
            assertEquals(listOf("remove school"), repository.outsideWrites)
        }
    }

    private val broken = outsideCalendar(error = OutsideCalendarError.NotFound)
    private val askOwner = hasText("Ask Anna Nowak, who added it, to replace the link.", substring = true)

    @Test
    fun withViewOnlyACalendarIsOnlyHidden() {
        has(broken)
        screen(viewModel(CalendarFixture.viewer, opened = "school")) {
            waitFor(askOwner)
            onNode(isToggleable()).assertExists()
            onNode(hasText("Edit the calendar")).assertDoesNotExist()
            onNode(hasContentDescription("More options")).assertDoesNotExist()
            onNode(hasContentDescription("Refresh now")).assertDoesNotExist()
            onNode(hasTestTag("outside-calendars-add")).assertDoesNotExist()
        }
    }

    @Test
    fun anotherMemberWithEditChangesItButNotItsLink() {
        has(broken)
        val child = CalendarPermissions(memberId = "m2", role = MemberRole.Child, isAdmin = false, permission = ModulePermission.Edit)
        screen(viewModel(child, opened = "school")) {
            waitFor(askOwner)
            onNode(hasText("Edit the calendar")).assertExists()
            onNode(hasContentDescription("Refresh now")).assertExists()
            onNode(hasContentDescription("More options")).assertDoesNotExist()
        }
    }

    @Test
    fun aParentReplacesTheLinkOnceItsOwnerLeft() {
        has(broken.copy(owner = OutsideCalendarOwner("m9", "Ewa", removed = true)))
        screen(viewModel(opened = "school")) {
            waitFor(hasText("then replace it here", substring = true))
            onNode(hasTestTag("outside-calendar-error")).performClick()
            waitFor(hasText("Nobody can see the link again.", substring = true))
        }
    }
}
