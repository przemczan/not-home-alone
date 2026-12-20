package com.nothomealone.chat

import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsNotEnabled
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
import com.nothomealone.SystemBack
import com.nothomealone.chat.ChatStates.ANNA
import com.nothomealone.chat.ChatStates.DM_JAN
import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.ChatStates.GRANDMA
import com.nothomealone.chat.ChatStates.JAN
import com.nothomealone.chat.ChatStates.TOMEK
import com.nothomealone.chat.data.ChatDrafts
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.TypingStore
import com.nothomealone.chat.ui.ChatNotice
import com.nothomealone.chat.ui.ConversationContent
import com.nothomealone.chat.ui.ConversationViewModel
import com.nothomealone.chat.ui.conversationActionsOf
import com.nothomealone.chat.upload.JvmFilePickers
import com.nothomealone.chat.upload.PickedFile
import com.nothomealone.data.cache.LoadState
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
    private val uploadQueue = FakeUploadQueue()
    private val back = SystemBack()
    private lateinit var model: ConversationViewModel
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
        val clock =
            object : Clock {
                override fun now(): Instant = ChatStates.NOW
            }
        val typingStore = TypingStore(CoroutineScope(UnconfinedTestDispatcher()))
        model = ConversationViewModel(conversationId, repository, ChatDrafts(), typingStore, uploadQueue, FakeFileTransfers(), clock)
        setContent {
            back.Provide {
                NhaTheme {
                    val uiState by model.uiState.collectAsState()
                    val draft by model.draft.collectAsState()
                    ConversationContent(
                        uiState = uiState,
                        draft = draft,
                        now = ChatStates.NOW,
                        timeZone = TimeZone.UTC,
                        snackbar = rememberSnackbarHostState(),
                        actions = conversationActionsOf(model, onBack = { copied += "back" }, onOpenLink = {}) { copied += it },
                    )
                }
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
            assertEquals(DM_JAN, runBlocking { model.opened.first() })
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

    private val attach = hasContentDescription("Attach files") and hasRole(Role.Button)

    @Test
    fun thePaperclipOpensTheAttachSheetAndBackClosesItFirst() =
        runComposeUiTest {
            showConversation()
            onNode(attach).performClick()
            waitForIdle()
            onNode(hasText("Take a photo or a video")).assertExists()
            onNode(hasText("Up to 10 at once")).assertExists()
            onNode(hasText("Any kind of file")).assertExists()

            runOnUiThread { back.press() }
            waitForIdle()

            onNode(hasText("Take a photo or a video")).assertDoesNotExist()
            onNode(field).assertExists()
            assertTrue("back" !in copied, "the screen stays")
        }

    @Test
    fun theFilesLimitShowsOnceTheServerSaidIt() =
        runComposeUiTest {
            uploadQueue.maxFileSizeState.value = 100L * 1024 * 1024
            showConversation()
            onNode(attach).performClick()
            waitForIdle()

            onNode(hasText("Any kind, up to 100 MB each")).assertExists()
        }

    @Test
    fun pickedFilesStartUploadingIntoTheTray() =
        runComposeUiTest {
            JvmFilePickers.next = listOf(PickedFile("content://picked/IMG_2041.jpg"), PickedFile("content://picked/notes.pdf"))
            showConversation()
            onNode(attach).performClick()
            waitForIdle()

            tap("Photos and videos")

            onNode(hasText("Take a photo or a video")).assertDoesNotExist()
            assertEquals(listOf("add $GENERAL content://picked/IMG_2041.jpg,content://picked/notes.pdf"), uploadQueue.calls)
            onNode(hasText("IMG_2041.jpg")).assertExists()
            onNode(hasText("0 of 2 uploaded")).assertExists()
            onNode(hasContentDescription("Send") and hasRole(Role.Button)).assertIsNotEnabled()
        }

    @Test
    fun aPhoneWithNoCameraAppSaysSo() =
        runComposeUiTest {
            JvmFilePickers.hasCamera = false
            showConversation()
            onNode(attach).performClick()
            waitForIdle()

            tap("Camera")

            assertEquals(ChatNotice.NoCameraApp, runBlocking { model.notices.first() })
        }

    @Test
    fun thePaperclipIsOffWhileEditing() =
        runComposeUiTest {
            showConversation()
            longPress("Sure, after 16:00")
            tap("Edit")

            onNode(attach).assertIsNotEnabled()
        }
}
