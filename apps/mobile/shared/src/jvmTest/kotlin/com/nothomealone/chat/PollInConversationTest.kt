package com.nothomealone.chat

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeRight
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.Poll
import com.nothomealone.chat.data.PollCan
import com.nothomealone.chat.ui.ConversationContent
import com.nothomealone.chat.ui.ConversationScreenActions
import com.nothomealone.chat.ui.poll.OpenedPollEvent
import com.nothomealone.chat.ui.poll.rememberPollEvent
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.NewEventRequest
import com.nothomealone.modules.NewEventSlot
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_form_make_event
import com.nothomealone.resources.ic_calendar_plus
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** A poll in its message, and the event made from it, on [ConversationContent] with a form of the test's own. */
@OptIn(ExperimentalTestApi::class)
class PollInConversationTest {
    private val calls = mutableListOf<String>()
    private var uiState by mutableStateOf(PollStates.uiState(PollStates.open))
    private var opened by mutableStateOf<OpenedPollEvent?>(null)
    private var offered by mutableStateOf<NewEventSlot?>(TestForm)
    private var shown by mutableStateOf(true)

    private object TestForm : NewEventSlot {
        override val label = Res.string.calendar_form_make_event
        override val icon = Res.drawable.ic_calendar_plus

        @Composable
        override fun form(
            request: NewEventRequest,
            navigator: ShellNavigator,
            snackbar: SnackbarHostState,
            onClosed: () -> Unit,
        ): DockPanel = DockPanel(key = "test-form", title = "New event", onClose = onClosed) { PanelTitle("New event") }
    }

    private fun ComposeUiTest.show(poll: Poll) {
        uiState = PollStates.uiState(poll)
        setContent {
            NhaTheme {
                val kept = rememberSaveableStateHolder()
                if (shown) kept.SaveableStateProvider("chat") { Chat() }
            }
        }
        waitForIdle()
    }

    @Composable
    private fun Chat() {
        val snackbar = rememberSnackbarHostState()
        ConversationContent(
            uiState = uiState,
            draft = ComposerDraft(),
            now = ChatStates.NOW,
            timeZone = TimeZone.UTC,
            snackbar = snackbar,
            pollEvent =
                rememberPollEvent(
                    offered = offered,
                    opened = opened,
                    onOpened = { opened = it },
                    messages = (uiState.messages as? LoadState.Content)?.data?.messages,
                    navigator = FakeShellNavigator(),
                    snackbar = snackbar,
                ),
            actions =
                ConversationScreenActions(
                    onVote = { message, option -> calls += "vote ${message.id} $option" },
                    onClosePoll = { calls += "close ${it.id}" },
                    onReply = { calls += "reply ${it.id}" },
                ),
        )
    }

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    private val saturday = hasContentDescription("Sat 26 Dec, 18:00, 2 votes: Ola, Tomek")

    private fun ComposeUiTest.tap(text: String) {
        waitFor(button(text))
        onNode(button(text)).performClick()
        waitForIdle()
    }

    @Test
    fun aTapOnAnOptionVotesAHoldOpensTheOptionsAndASwipeReplies() =
        runDesktopComposeUiTest(WIDTH, HEIGHT) {
            show(PollStates.open)

            onNode(saturday).performClick()
            waitForIdle()
            assertEquals(listOf("vote p1 sat"), calls)
            onNode(button("Copy")).assertDoesNotExist()

            onNode(saturday).performTouchInput { swipeRight() }
            waitForIdle()
            assertEquals(listOf("vote p1 sat", "reply p1"), calls)

            onNode(saturday).performTouchInput { longClick() }
            waitFor(button("Copy"))
            onNode(button("Edit")).assertDoesNotExist()
            assertEquals(2, calls.size)
        }

    @Test
    fun closingAPollAsksFirst() =
        runDesktopComposeUiTest(WIDTH, HEIGHT) {
            show(PollStates.open)
            onNode(saturday).performTouchInput { longClick() }

            tap("Close the poll")
            waitFor(hasText("Close this poll?"))
            assertEquals(emptyList(), calls)
            tap("Close the poll")

            assertEquals(listOf("close p1"), calls)
        }

    @Test
    fun aMemberWhoMayOnlyViewSeesTheVotesAndWhoVotedButNoWayToVoteOrClose() =
        runDesktopComposeUiTest(WIDTH, HEIGHT) {
            show(PollStates.open.copy(can = PollCan(vote = false, close = false)))

            onNode(isToggleable()).assertDoesNotExist()
            onNode(hasContentDescription("Who voted: 4 voted")).performClick()
            waitFor(hasText("Who voted"))
            onNode(hasText("3 votes")).assertExists()
            onNode(button("Close the poll")).assertDoesNotExist()
        }

    @Test
    fun aClosedPollOfDaysOpensTheFormWhichStaysAsThePollAndTheModulesChange() =
        runDesktopComposeUiTest(WIDTH, HEIGHT) {
            show(PollStates.closedDays)
            tap("Make an event")
            val request = NewEventRequest("Film night?", NewEventRequest.Start.Day(LocalDate(2026, 12, 26)))
            assertEquals(request, opened?.request)

            uiState = uiState.copy(messages = LoadState.Content(ConversationMessages(emptyList(), hasOlder = false), LOADED_AT))
            offered = null
            waitForIdle()

            onNode(hasText("New event")).assertExists()
            assertEquals(request, opened?.request)
        }

    @Test
    fun onATieTheEventIsOnTheDatePickedAndClosingItReturnsToTheChat() =
        runDesktopComposeUiTest(WIDTH, HEIGHT) {
            show(PollStates.tie)
            tap("Make an event")
            waitFor(hasText("Pick the date"))
            tap("Sun 27 Dec, 17:00")
            waitUntil(timeoutMillis = 5_000) { opened != null }
            assertEquals(
                NewEventRequest("Film night?", NewEventRequest.Start.DayAndTime(LocalDateTime(2026, 12, 27, 17, 0))),
                opened?.request,
            )

            waitFor(hasText("New event"))
            onNode(hasContentDescription("Close") and hasRole(Role.Button)).performClick()
            waitForIdle()
            assertNull(opened)
            onNode(button("Make an event")).assertExists()
        }

    @Test
    fun afterTheAppWasEndedTheFormIsFilledInAgainOnceThePollIsLoaded() =
        runDesktopComposeUiTest(WIDTH, HEIGHT) {
            show(PollStates.closed)
            tap("Make an event")
            val request = opened?.request
            val loaded = uiState

            shown = false
            waitForIdle()
            opened = null
            uiState = loaded.copy(messages = LoadState.Loading)
            shown = true
            waitForIdle()
            assertNull(opened)

            uiState = loaded
            waitForIdle()
            assertEquals(request, opened?.request)
        }

    @Test
    fun makingAnEventNeedsAFormOfferedAndAConnection() =
        runDesktopComposeUiTest(WIDTH, HEIGHT) {
            show(PollStates.closed)
            onNode(button("Make an event")).assertExists()

            offered = null
            waitForIdle()
            onNode(button("Make an event")).assertDoesNotExist()

            offered = TestForm
            uiState = uiState.copy(offline = true)
            waitForIdle()
            onNode(button("Make an event")).assertDoesNotExist()
        }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
