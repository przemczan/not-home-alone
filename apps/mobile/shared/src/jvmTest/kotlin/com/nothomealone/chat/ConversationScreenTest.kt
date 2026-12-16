package com.nothomealone.chat

import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.percentOffset
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.chat.ChatStates.ANNA
import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.ChatStates.GRANDMA
import com.nothomealone.chat.ChatStates.JAN
import com.nothomealone.chat.ChatStates.TOMEK
import com.nothomealone.chat.data.ChatDrafts
import com.nothomealone.chat.data.TypingStore
import com.nothomealone.chat.ui.ConversationContent
import com.nothomealone.chat.ui.ConversationViewModel
import com.nothomealone.chat.ui.components.MENTION_LIST_TAG
import com.nothomealone.chat.ui.components.mentionRowTag
import com.nothomealone.chat.ui.conversationActionsOf
import com.nothomealone.data.cache.LoadState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.TimeZone
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Instant

/** One conversation's own behaviour (design 7.2, 7.3, 7.9), on [ConversationContent] wired to its view model. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class ConversationScreenTest {
    private val repository = FakeChatRepository()
    private val copied = mutableListOf<String>()
    private val field = hasSetTextAction()

    @BeforeTest
    fun setMain() {
        // The view model's changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
        repository.conversationState(GENERAL).value = LoadState.Content(ConversationFixture.general, LOADED_AT)
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun ComposeUiTest.showConversation() {
        val clock =
            object : Clock {
                override fun now(): Instant = ChatStates.NOW
            }
        val typingStore = TypingStore(CoroutineScope(UnconfinedTestDispatcher()))
        val model = ConversationViewModel(GENERAL, repository, ChatDrafts(), typingStore, clock)
        setContent {
            NhaTheme {
                val uiState by model.uiState.collectAsState()
                val draft by model.draft.collectAsState()
                ConversationContent(
                    uiState = uiState,
                    draft = draft,
                    now = ChatStates.NOW,
                    timeZone = TimeZone.UTC,
                    snackbar = rememberSnackbarHostState(),
                    actions = conversationActionsOf(model, onBack = {}) { copied += it },
                )
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.longPress(text: String) {
        // Low in the bubble: a press on its quote is the quote's.
        onNode(hasText(text)).performTouchInput { longClick(percentOffset(0.5f, 0.9f)) }
        waitFor(hasText("Copy") and hasRole(Role.Button))
    }

    private fun ComposeUiTest.tap(text: String) {
        onAllNodes(hasText(text) and hasRole(Role.Button)).onLast().performClick()
        waitForIdle()
    }

    private fun ComposeUiTest.action(text: String) = onNode(hasText(text) and hasRole(Role.Button))

    @Test
    fun replyPutsTheStripOverTheTextAndItsXKeepsTheText() =
        runComposeUiTest {
            showConversation()
            onNode(field).performTextInput("Sure")
            longPress("@Anna can Kuba come over after school?")

            tap("Reply")
            onNode(hasText("Replying to Jan")).assertExists()

            onNode(hasContentDescription("Cancel reply")).performClick()
            waitForIdle()
            onNode(hasText("Replying to Jan")).assertDoesNotExist()
            onNode(field and hasText("Sure")).assertExists()
        }

    @Test
    fun editPutsTheTextInTheComposerUnderTheEditStrip() =
        runComposeUiTest {
            showConversation()
            longPress("Sure, after 16:00")

            tap("Edit")

            onNode(hasText("Edit the message")).assertExists()
            onNode(field and hasText("Sure, after 16:00")).assertExists()
        }

    @Test
    fun theActionsAreOnlyThoseTheMessageAllows() =
        runComposeUiTest {
            showConversation()

            // Jan's message: no edit or delete.
            longPress("@Anna can Kuba come over after school?")
            listOf("Reply", "Copy", "Pin").forEach { action(it).assertExists() }
            listOf("Edit", "Delete", "Unpin").forEach { action(it).assertDoesNotExist() }

            tap("Copy")
            assertEquals(listOf("@Anna can Kuba come over after school?"), copied)

            // Tomek's pinned message offers Unpin.
            longPress("Shopping list for the weekend is up")
            action("Unpin").assertExists()
            action("Pin").assertDoesNotExist()
            tap("Unpin")
            assertEquals("setPinned $GENERAL g3 false", repository.calls.last())

            // Anna's own: every action.
            longPress("Sure, after 16:00")
            listOf("Reply", "Copy", "Pin", "Edit", "Delete").forEach { action(it).assertExists() }
        }

    @Test
    fun deleteAsksFirst() =
        runComposeUiTest {
            showConversation()
            longPress("Sure, after 16:00")

            tap("Delete")
            onNode(hasText("Delete this message?")).assertExists()
            assertTrue(repository.calls.none { it.startsWith("deleteMessage") })

            tap("Delete")
            assertEquals("deleteMessage $GENERAL g5", repository.calls.last())
            onNode(hasText("Delete this message?")).assertDoesNotExist()
        }

    @Test
    fun aQuickReactionGivesItAndCloses() =
        runComposeUiTest {
            showConversation()
            longPress("@Anna can Kuba come over after school?")

            onNode(hasContentDescription("Thumbs up") and hasRole(Role.Button)).performClick()
            waitForIdle()

            assertEquals("setReaction $GENERAL g6 👍 true", repository.calls.last())
            action("Copy").assertDoesNotExist()
        }

    @Test
    fun typingAtOpensTheConversationsMembersButTheViewer() =
        runComposeUiTest {
            showConversation()

            onNode(field).performTextInput("Who's free? @")
            waitFor(hasTestTag(MENTION_LIST_TAG))

            listOf(TOMEK, JAN).forEach { onNode(hasTestTag(mentionRowTag(it))).assertExists() }
            listOf(ANNA, GRANDMA).forEach { onNode(hasTestTag(mentionRowTag(it))).assertDoesNotExist() }
        }

    @Test
    fun aReadOnlyConversationShowsWhyInsteadOfTheComposer() =
        runComposeUiTest {
            val general = ConversationFixture.general
            repository.conversationState(GENERAL).value =
                LoadState.Content(general.copy(can = general.can.copy(post = false)), LOADED_AT)
            showConversation()

            onNode(hasText("You can read this conversation but not write in it.")).assertExists()
            onNode(field).assertDoesNotExist()
        }
}
