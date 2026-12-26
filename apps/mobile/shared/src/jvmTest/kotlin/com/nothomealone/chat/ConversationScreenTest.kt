package com.nothomealone.chat

import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.percentOffset
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.chat.ChatStates.ANNA
import com.nothomealone.chat.ChatStates.DM_JAN
import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.ChatStates.GRANDMA
import com.nothomealone.chat.ChatStates.JAN
import com.nothomealone.chat.ChatStates.PARENTS
import com.nothomealone.chat.ChatStates.TOMEK
import com.nothomealone.chat.data.AttachRequests
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.MessageJumps
import com.nothomealone.chat.ui.ChatNotice
import com.nothomealone.chat.ui.ConversationContent
import com.nothomealone.chat.ui.ConversationViewModel
import com.nothomealone.chat.ui.conversationActionsOf
import com.nothomealone.data.cache.LoadState
import com.nothomealone.files.CameraAnswer
import com.nothomealone.files.upload.FakeUploadQueue
import com.nothomealone.files.upload.JvmFilePickers
import com.nothomealone.files.upload.PickedFile
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.mentions.MENTION_LIST_TAG
import com.nothomealone.ui.mentions.mentionRowTag
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.TimeZone
import java.io.IOException
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.minutes

/** One conversation's own behaviour, on [ConversationContent] wired to its view model. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class ConversationScreenTest {
    private val repository = FakeChatRepository()
    private val copied = mutableListOf<String>()
    private val uploadQueue = FakeUploadQueue()
    private val messageJumps = MessageJumps()
    private val attachRequests = AttachRequests()
    private val back = SystemBack()
    private lateinit var model: ConversationViewModel

    /** Whether the chat shows, rather than a screen pushed over it. */
    private var inFront by mutableStateOf(true)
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
        JvmFilePickers.next = null
        JvmFilePickers.hasCamera = true
    }

    private fun ComposeUiTest.showConversation(conversationId: String = GENERAL) {
        model =
            ConversationFixture.viewModel(
                scope = CoroutineScope(UnconfinedTestDispatcher()),
                repository = repository,
                conversationId = conversationId,
                uploadQueue = uploadQueue,
                messageJumps = messageJumps,
                attachRequests = attachRequests,
            )
        setContent {
            back.Provide {
                NhaTheme {
                    val uiState by model.uiState.collectAsState()
                    val draft by model.draft.collectAsState()
                    val pollForm by model.pollForm.collectAsState()
                    val kept = rememberSaveableStateHolder()
                    if (inFront) {
                        kept.SaveableStateProvider("chat") {
                            ConversationContent(
                                uiState = uiState,
                                draft = draft,
                                now = ChatStates.NOW,
                                timeZone = TimeZone.UTC,
                                snackbar = rememberSnackbarHostState(),
                                pollForm = pollForm,
                                actions =
                                    conversationActionsOf(
                                        model,
                                        onBack = { copied += "back" },
                                        onOpenLink = {},
                                        onCopy = { copied += it },
                                    ),
                            )
                        }
                    }
                }
            }
        }
        waitForIdle()
    }

    /** A message's options, by a tap low in it: one on its quote is the quote's. */
    private fun ComposeUiTest.openOptions(text: String) {
        onNode(hasText(text)).performTouchInput { click(percentOffset(0.5f, 0.9f)) }
        waitFor(hasText("Copy") and hasRole(Role.Button))
    }

    private fun ComposeUiTest.tap(text: String) {
        onAllNodes(hasText(text) and hasRole(Role.Button)).onLast().performClick()
        waitForIdle()
    }

    private fun ComposeUiTest.action(text: String) = onNode(hasText(text) and hasRole(Role.Button))

    private fun messageButton(name: String) = hasContentDescription("Message $name") and hasRole(Role.Button)

    @Test
    fun anotherMembersAvatarOpensTheirDirectMessageNeverTheViewersOwnOrARemovedMembers() =
        runComposeUiTest {
            repository.messagesState(GENERAL).value =
                LoadState.Content(
                    ConversationMessages(
                        ChatStates.generalMessages + ChatStates.message("g7", GRANDMA, "Love you all", "2026-12-16T09:20:00Z"),
                        hasOlder = false,
                    ),
                    LOADED_AT,
                )
            showConversation()

            onNode(messageButton("Anna")).assertDoesNotExist()
            onNode(messageButton("Grandma")).assertDoesNotExist()
            onNode(messageButton("Jan")).performClick()
            waitForIdle()

            assertEquals("openDirectMessage $JAN", repository.calls.last())
            assertEquals(DM_JAN, runBlocking { model.directMessages.opened.first() })
        }

    @Test
    fun theOtherMembersAvatarInTheirDirectMessageOpensNothing() =
        runComposeUiTest {
            repository.conversationState(DM_JAN).value = LoadState.Content(ChatStates.directMessage(DM_JAN, JAN), LOADED_AT)
            repository.messagesState(DM_JAN).value =
                LoadState.Content(
                    ConversationMessages(
                        listOf(ChatStates.message("d1", JAN, "Can I stay up late?", "2026-12-16T09:15:00Z", conversationId = DM_JAN)),
                        hasOlder = false,
                    ),
                    LOADED_AT,
                )
            showConversation(DM_JAN)

            onNode(hasText("Can I stay up late?")).assertExists()
            onNode(messageButton("Jan")).assertDoesNotExist()
        }

    @Test
    fun aChatAskedToSendAFileOpensItsAttachPanelOnce() =
        runComposeUiTest {
            attachRequests.ask(GENERAL)
            showConversation()

            waitFor(hasText("Camera") and hasRole(Role.Button))
            assertFalse(runBlocking { attachRequests.requestedIn(GENERAL).first() })
        }

    @Test
    fun aPollIsWrittenFromThePlusStaysWhenItFailsAndIsPosted() =
        runComposeUiTest {
            showConversation()
            onNode(hasContentDescription("Send a file or a poll")).performClick()
            waitFor(hasText("New poll") and hasRole(Role.Button))
            tap("New poll")
            waitFor(hasTestTag("poll-form-question"))
            onNode(hasTestTag("poll-form-question")).performTextInput("Dinner?")
            onNode(hasTestTag("poll-form-add")).performTextInput("Pizza")
            onNode(hasContentDescription("Add an option") and hasRole(Role.Button)).performClick()
            waitForIdle()
            tap("Send the poll")
            onNode(hasText("Write at least two options.")).assertExists()

            onNode(hasTestTag("poll-form-add")).performTextInput("Sushi")
            repository.failure = IOException("No route")
            tap("Send the poll")
            onNode(hasTestTag("poll-form-question") and hasText("Dinner?")).assertExists()

            repository.failure = null
            tap("Send the poll")
            waitUntil(timeoutMillis = 5_000) { onAllNodes(hasTestTag("poll-form-question")).fetchSemanticsNodes().isEmpty() }
            assertEquals(2, repository.calls.count { it.startsWith("postPoll $GENERAL") })
        }

    @Test
    fun replyShowsOverTheTextAndTheCrossEndsItKeepingTheText() =
        runComposeUiTest {
            showConversation()
            onNode(field).performTextInput("Sure")
            openOptions("@Anna can Kuba come over after school?")

            tap("Reply")
            onNode(hasText("Replying to Jan")).assertExists()

            onNode(hasContentDescription("Cancel reply")).performClick()
            waitForIdle()
            onNode(hasText("Replying to Jan")).assertDoesNotExist()
            onNode(field and hasText("Sure")).assertExists()
        }

    @Test
    fun theOptionsStayWhileTypingAndOpeningThemKeepsTheText() =
        runComposeUiTest {
            showConversation()
            onNode(field).performTextInput("On my way")
            waitForIdle()
            onNode(field).assertIsFocused()

            onNode(hasContentDescription("More options") and hasRole(Role.Button)).performClick()
            waitFor(hasContentDescription("Close") and hasRole(Role.Button))
            onNode(hasContentDescription("Close") and hasRole(Role.Button)).performClick()
            waitForIdle()

            onNode(field and hasText("On my way")).assertExists()
        }

    @Test
    fun editPutsTheTextInTheFieldWithTheCheckThatSavesItAndTheCrossEndsIt() =
        runComposeUiTest {
            showConversation()
            openOptions("Sure, after 16:00")

            tap("Edit")

            onNode(hasText("Editing your message")).assertExists()
            onNode(hasContentDescription("Save the message") and hasRole(Role.Button)).assertExists()
            onNode(field and hasText("Sure, after 16:00")).assertExists()

            onNode(hasContentDescription("Cancel editing")).performClick()
            waitForIdle()
            onNode(hasText("Editing your message")).assertDoesNotExist()
        }

    @Test
    fun theActionsAreOnlyThoseTheMessageAllows() =
        runComposeUiTest {
            showConversation()

            // Jan's message: no edit or delete.
            openOptions("@Anna can Kuba come over after school?")
            listOf("Reply", "Copy", "Pin").forEach { action(it).assertExists() }
            listOf("Edit", "Delete the message", "Unpin").forEach { action(it).assertDoesNotExist() }

            tap("Copy")
            assertEquals(listOf("@Anna can Kuba come over after school?"), copied)

            // Tomek's pinned message offers Unpin.
            openOptions("Shopping list for the weekend is up")
            action("Unpin").assertExists()
            action("Pin").assertDoesNotExist()
            tap("Unpin")
            assertEquals("setPinned $GENERAL g3 false", repository.calls.last())

            // Anna's own: every action.
            openOptions("Sure, after 16:00")
            listOf("Reply", "Copy", "Pin", "Edit", "Delete the message").forEach { action(it).assertExists() }
        }

    @Test
    fun deleteAsksFirst() =
        runComposeUiTest {
            showConversation()
            openOptions("Sure, after 16:00")

            tap("Delete the message")
            onNode(hasText("Delete this message?")).assertExists()
            assertTrue(repository.calls.none { it.startsWith("deleteMessage") })

            tap("Delete the message")
            assertEquals("deleteMessage $GENERAL g5", repository.calls.last())
            onNode(hasText("Delete this message?")).assertDoesNotExist()
        }

    @Test
    fun aQuickReactionGivesItAndCloses() =
        runComposeUiTest {
            showConversation()
            openOptions("@Anna can Kuba come over after school?")

            onNode(hasContentDescription("Thumbs up") and hasRole(Role.Button)).performClick()
            waitForIdle()

            assertEquals("setReaction $GENERAL g6 👍 true", repository.calls.last())
            action("Copy").assertDoesNotExist()
        }

    @Test
    fun typingAtListsTheConversationsMembersButTheViewer() =
        runComposeUiTest {
            showConversation()

            onNode(field).performTextInput("Who's free? @")
            waitFor(hasTestTag(MENTION_LIST_TAG))

            listOf(TOMEK, JAN).forEach { onNode(hasTestTag(mentionRowTag(it))).assertExists() }
            listOf(ANNA, GRANDMA).forEach { onNode(hasTestTag(mentionRowTag(it))).assertDoesNotExist() }
        }

    @Test
    fun typingWorksWhileTheChatLoadsAndSendingWaits() =
        runComposeUiTest {
            repository.conversationState(GENERAL).value = LoadState.Loading
            showConversation()

            onNode(field).performTextInput("On my way")
            waitForIdle()
            onNode(send).assertIsNotEnabled()

            repository.conversationState(GENERAL).value = LoadState.Content(ConversationFixture.general, LOADED_AT)
            waitForIdle()
            onNode(field and hasText("On my way")).assertExists()
            onNode(send).assertIsEnabled()
        }

    @Test
    fun aReadOnlyConversationShowsWhyInsteadOfTheField() =
        runComposeUiTest {
            val general = ConversationFixture.general
            repository.conversationState(GENERAL).value =
                LoadState.Content(general.copy(can = general.can.copy(post = false)), LOADED_AT)
            showConversation()

            onNode(hasText("You can read this conversation but not write in it.")).assertExists()
            onNode(field).assertDoesNotExist()
        }

    private val attach = hasContentDescription("Send a file or a poll") and hasRole(Role.Button)

    private val send = hasContentDescription("Send") and hasRole(Role.Button)

    @Test
    fun thePlusTurnsIntoSendWhileWriting() =
        runComposeUiTest {
            showConversation()
            onNode(send).assertDoesNotExist()

            onNode(field).performTextInput("On my way")
            waitForIdle()
            onNode(attach).assertDoesNotExist()
            onNode(send).performClick()
            waitForIdle()

            assertTrue("postMessage $GENERAL On my way" in repository.calls)
            onNode(attach).assertExists()
        }

    @Test
    fun thePlusOpensThePanelToAttachAndBackClosesItFirst() =
        runComposeUiTest {
            showConversation()
            onNode(attach).performClick()
            waitForIdle()
            listOf("Camera", "Photos and videos", "Files").forEach { action(it).assertExists() }

            runOnUiThread { back.press() }
            waitForIdle()

            action("Camera").assertDoesNotExist()
            onNode(field).assertExists()
            assertTrue("back" !in copied, "the screen stays")
        }

    @Test
    fun pickedFilesAreSentAtOnceAndShowAtTheEndWhileTheFieldStaysFree() =
        runComposeUiTest {
            JvmFilePickers.next = listOf(PickedFile("content://picked/IMG_2041.jpg"), PickedFile("content://picked/notes.pdf"))
            showConversation()
            onNode(attach).performClick()
            waitForIdle()

            tap("Photos and videos")

            assertEquals(listOf("add $GENERAL content://picked/IMG_2041.jpg,content://picked/notes.pdf"), uploadQueue.calls)
            onNode(hasText("Being sent")).assertExists()
            onNode(hasText("IMG_2041.jpg", substring = true)).assertExists()
            onNode(hasText("Sending 1 of 2")).assertExists()
            onNode(field).performTextInput("Look at these")
            waitForIdle()
            onNode(send).assertIsEnabled()
        }

    @Test
    fun aPhoneWithNoCameraSaysSo() =
        runComposeUiTest {
            JvmFilePickers.hasCamera = false
            showConversation()
            onNode(attach).performClick()
            waitForIdle()

            tap("Camera")

            assertEquals(ChatNotice.CameraUnavailable(CameraAnswer.None), runBlocking { model.notices.first() })
        }

    /** Tomek's messages m0 to the newest, [count] in all, a minute apart. */
    private fun longChat(count: Int) =
        List(count) { ChatStates.message("m$it", TOMEK, "Line $it", (ChatStates.NOW - (count - it).minutes).toString()) }

    @Test
    fun theNewCountGoesToTheFirstUnreadMessageAndLeaves() =
        runComposeUiTest {
            repository.messagesState(GENERAL).value = LoadState.Content(ConversationMessages(longChat(60), hasOlder = false), LOADED_AT)
            repository.conversationState(GENERAL).value =
                LoadState.Content(
                    ConversationFixture.general.copy(firstUnreadMessageId = "m20", lastReadMessageId = "m19", unreadCount = 40),
                    LOADED_AT,
                )
            showConversation()
            onNode(hasText("Line 59")).assertIsDisplayed()

            tap("40 new")

            onNode(hasText("Line 20")).assertIsDisplayed()
            onNode(hasText("New messages")).assertIsDisplayed()
            action("40 new").assertDoesNotExist()

            // Nor does it come back at the end of the list, with the member back from another screen.
            onNode(hasScrollToNodeAction()).performScrollToNode(hasText("Line 59"))
            runOnUiThread { inFront = false }
            waitForIdle()
            runOnUiThread { inFront = true }
            waitForIdle()
            onNode(hasText("Line 59")).assertIsDisplayed()
            action("40 new").assertDoesNotExist()
        }

    @Test
    fun aMessageAnotherScreenAskedForLoadsOlderPagesUntilItIsThere() =
        runComposeUiTest {
            val all = longChat(60)
            repository.messagesState(GENERAL).value = LoadState.Content(ConversationMessages(all.drop(40), hasOlder = true), LOADED_AT)
            repository.onRefreshMessages = { conversationId ->
                repository.messagesState(conversationId).value = LoadState.Content(ConversationMessages(all, hasOlder = false), LOADED_AT)
            }
            messageJumps.ask(GENERAL, "m5")

            showConversation()

            onNode(hasText("Line 5")).assertIsDisplayed()
        }

    @Test
    fun aPageThatFailsOnTheWayToAMessageIsNotAskedForOverAndOver() =
        runComposeUiTest {
            repository.messagesState(GENERAL).value =
                LoadState.Content(ConversationMessages(longChat(120).drop(20), hasOlder = true), LOADED_AT)
            messageJumps.ask(GENERAL, "m5")

            showConversation()

            assertEquals(1, repository.calls.count { it == "refreshMessages $GENERAL" })
        }

    @Test
    fun leavingFromTheChatsOptionsAsksFirst() =
        runComposeUiTest {
            showConversation(PARENTS)
            onNode(hasContentDescription("More options") and hasRole(Role.Button)).performClick()
            waitForIdle()

            tap("Leave the chat")
            assertTrue(repository.calls.none { it.startsWith("leaveConversation") })
            tap("Leave the chat")

            assertTrue("leaveConversation $PARENTS" in repository.calls)
        }
}
