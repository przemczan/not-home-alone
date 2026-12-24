package com.nothomealone.chat

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.MessageFile
import com.nothomealone.chat.ui.ChatNotices
import com.nothomealone.chat.ui.ConversationContent
import com.nothomealone.chat.ui.ConversationScreenActions
import com.nothomealone.chat.ui.ConversationUiState
import com.nothomealone.chat.ui.conversationActionsOf
import com.nothomealone.data.cache.LoadState
import com.nothomealone.files.FakeFileTransfers
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.LocalReducedMotion
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.TimeZone
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals

/** A message's files in its bubble and the image viewer, on [ConversationContent]. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class MessageFilesTest {
    private val downloaded = mutableListOf<MessageFile>()
    private val shared = mutableListOf<MessageFile>()
    private val back = SystemBack()
    private val replied = mutableListOf<String>()
    private val snackbar = SnackbarHostState()
    private val first = hasText("Today at 09:31 · 1 of 3")
    private val options = hasContentDescription("More options") and hasRole(Role.Button)

    @BeforeTest
    fun setUp() {
        TestImages.install()
        // The view model's changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun ComposeUiTest.showFiles(uiState: ConversationUiState = MessageFilesFixture.uiState()) {
        setContent {
            back.Provide {
                NhaTheme {
                    // Quick, with no frames of motion to draw.
                    CompositionLocalProvider(LocalReducedMotion provides true) {
                        ConversationContent(
                            uiState = uiState,
                            draft = ComposerDraft(),
                            now = ChatStates.NOW,
                            timeZone = TimeZone.UTC,
                            snackbar = snackbar,
                            actions =
                                ConversationScreenActions(
                                    onDownload = { downloaded += it },
                                    onShare = { shared += it },
                                    onReply = { replied += it.id },
                                ),
                        )
                    }
                }
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.waitForGone(matcher: SemanticsMatcher) {
        waitUntil(timeoutMillis = 5_000) { onAllNodes(matcher).fetchSemanticsNodes().isEmpty() }
    }

    private fun ComposeUiTest.openFirst() {
        onNode(hasContentDescription("Open IMG_2041.jpg")).performClick()
        waitFor(first)
    }

    private fun ComposeUiTest.tap(matcher: SemanticsMatcher) {
        onNode(matcher).performClick()
        waitForIdle()
    }

    private fun ComposeUiTest.pressBack() {
        runOnUiThread { back.press() }
        waitForIdle()
    }

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    @Test
    fun swipingTheImageTappedMovesToTheNextAndTheDockSavesTheOneShown() =
        runDesktopComposeUiTest(width = 360, height = 780) {
            showFiles()
            openFirst()
            onNode(hasText("Anna") and isHeading()).assertExists()

            onNode(hasContentDescription("IMG_2041.jpg")).performTouchInput { swipeLeft() }
            waitFor(hasText("Today at 09:31 · 2 of 3"))
            tap(hasContentDescription("Save to this phone") and hasRole(Role.Button))
            tap(options)
            waitFor(hasText("IMG_2042.jpg") and isHeading())
            onNode(hasText("3.1 MB · 1200 × 1600")).assertExists()
            tap(button("Share outside the app"))

            assertEquals(listOf("p2"), downloaded.map { it.id })
            assertEquals(listOf("p2"), shared.map { it.id })
        }

    @Test
    fun replyClosesTheViewerAndStartsTheReply() =
        runDesktopComposeUiTest(width = 360, height = 780) {
            showFiles()
            openFirst()

            tap(button("Reply"))

            waitForGone(first)
            assertEquals(listOf("a3"), replied)
        }

    @Test
    fun whereTheMemberCantReplyTheWideButtonShowsTheMessageInTheChat() =
        runDesktopComposeUiTest(width = 360, height = 780) {
            val cant = MessageFilesFixture.messages.map { it.copy(can = it.can.copy(reply = false)) }
            showFiles(
                MessageFilesFixture.uiState().copy(
                    messages = LoadState.Content(ConversationMessages(cant, hasOlder = false), LOADED_AT),
                ),
            )
            openFirst()

            onNode(button("Reply")).assertDoesNotExist()
            tap(button("Show it in the chat"))

            waitForGone(first)
            onNode(hasText("Pool photos from Saturday")).assertIsDisplayed()
        }

    /** What a screen reader's tap on the picture does, with what it says. */
    private fun ComposeUiTest.pictureTap() =
        checkNotNull(
            onNode(hasContentDescription("IMG_2041.jpg"))
                .fetchSemanticsNode()
                .config
                .getOrNull(SemanticsActions.OnClick),
        )

    @Test
    fun aTapLeavesOnlyThePictureAndAnotherBringsTheRestBack() =
        runDesktopComposeUiTest(width = 360, height = 780) {
            showFiles()
            openFirst()
            assertEquals("Show only the picture", pictureTap().label)

            onNode(hasContentDescription("IMG_2041.jpg")).performTouchInput { click() }
            waitForGone(first)
            onNode(options).assertDoesNotExist()

            assertEquals("Show the title and the dock", pictureTap().label)
            runOnUiThread { pictureTap().action?.invoke() }
            waitFor(first)
        }

    @Test
    fun aSnackbarBringsTheDockItShowsInBack() =
        runDesktopComposeUiTest(width = 360, height = 780) {
            showFiles()
            openFirst()
            runOnUiThread { pictureTap().action?.invoke() }
            waitForGone(first)

            CoroutineScope(UnconfinedTestDispatcher()).launch { snackbar.show("Saved to Downloads") }

            waitFor(first)
            onNode(hasText("Saved to Downloads")).assertIsDisplayed()
        }

    @Test
    fun backClosesTheOptionsThenTheViewer() =
        runDesktopComposeUiTest(width = 360, height = 780) {
            showFiles()
            openFirst()
            tap(options)
            waitFor(button("Show it in the chat"))

            pressBack()
            onNode(button("Save the original")).assertDoesNotExist()
            onNode(first).assertExists()

            pressBack()
            waitForGone(first)
            onNode(hasText("Pool photos from Saturday")).assertExists()
        }

    @Test
    fun aFileRowShowsItsNameAndSizeAndDownloadsIt() =
        runDesktopComposeUiTest(width = 360, height = 780) {
            showFiles()
            val row = hasText("swimming-timetable.pdf") and hasText("240 KB") and hasClickAction()

            onNode(row).performClick()

            assertEquals(listOf("d1"), downloaded.map { it.id })
        }

    @Test
    fun aVideoDownloadsItsOriginal() =
        runDesktopComposeUiTest(width = 360, height = 780) {
            showFiles()

            onNode(hasContentDescription("Video VID_2043.mp4") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("v1"), downloaded.map { it.id })
            onNode(button("Reply")).assertDoesNotExist()
        }

    @Test
    fun aSavedFileSaysSoInASnackbar() =
        runDesktopComposeUiTest(width = 360, height = 780) {
            val repository = FakeChatRepository()
            repository.conversationState(GENERAL).value = MessageFilesFixture.uiState().conversation
            repository.messagesState(GENERAL).value = LoadState.Content(MessageFilesFixture.conversationMessages, LOADED_AT)
            val fileTransfers = FakeFileTransfers()
            val model =
                ConversationFixture.viewModel(CoroutineScope(UnconfinedTestDispatcher()), repository, fileTransfers = fileTransfers)
            setContent {
                NhaTheme {
                    val uiState by model.uiState.collectAsState()
                    val draft by model.draft.collectAsState()
                    val snackbar = rememberSnackbarHostState()
                    ChatNotices(notices = model.notices, snackbar = snackbar)
                    ConversationContent(
                        uiState = uiState,
                        draft = draft,
                        now = ChatStates.NOW,
                        timeZone = TimeZone.UTC,
                        snackbar = snackbar,
                        actions = conversationActionsOf(model, onBack = {}, onOpenLink = {}, onCopy = {}),
                    )
                }
            }
            waitForIdle()

            onNode(hasText("swimming-timetable.pdf") and hasClickAction()).performClick()

            waitFor(hasText("Saved to Downloads"))
            assertEquals(listOf(MessageFilesFixture.timetable.url), fileTransfers.saved)
        }
}
