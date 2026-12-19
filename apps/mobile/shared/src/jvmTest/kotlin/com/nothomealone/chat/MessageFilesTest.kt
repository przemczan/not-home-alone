package com.nothomealone.chat

import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.data.ChatDrafts
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.data.MessageFile
import com.nothomealone.chat.data.TypingStore
import com.nothomealone.chat.ui.ChatNotices
import com.nothomealone.chat.ui.ConversationContent
import com.nothomealone.chat.ui.ConversationScreenActions
import com.nothomealone.chat.ui.ConversationViewModel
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
import kotlin.time.Clock
import kotlin.time.Instant

/** A message's files in its bubble and the image viewer (design 7.2, 7.7), on [ConversationContent]. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class MessageFilesTest {
    private val downloaded = mutableListOf<MessageFile>()
    private val shared = mutableListOf<MessageFile>()
    private val back = SystemBack()
    private val position = hasText("1 of 3")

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

    private fun ComposeUiTest.showFiles() {
        setContent {
            back.Provide {
                NhaTheme {
                    ConversationContent(
                        uiState = MessageFilesFixture.uiState(),
                        draft = ComposerDraft(),
                        now = ChatStates.NOW,
                        timeZone = TimeZone.UTC,
                        snackbar = rememberSnackbarHostState(),
                        actions = ConversationScreenActions(onDownload = { downloaded += it }, onShare = { shared += it }),
                    )
                }
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.waitForGone(matcher: SemanticsMatcher) {
        waitUntil(timeoutMillis = 5_000) { onAllNodes(matcher).fetchSemanticsNodes().isEmpty() }
    }

    @Test
    fun tappingAnImageOpensTheViewerAtIt() =
        runComposeUiTest {
            showFiles()

            onNode(hasContentDescription("Open IMG_2042.jpg") and hasRole(Role.Button)).performClick()

            waitFor(hasText("2 of 3"))
            onNode(hasText("Anna")).assertExists()
            onNode(hasText("Today, 09:31")).assertExists()
            onNode(hasText("IMG_2042.jpg")).assertExists()
        }

    @Test
    fun aSidewaysSwipeMovesToTheNextImage() =
        runComposeUiTest {
            showFiles()
            onNode(hasContentDescription("Open IMG_2041.jpg")).performClick()
            waitFor(position)

            onNode(hasContentDescription("IMG_2041.jpg")).performTouchInput { swipeLeft() }

            waitFor(hasText("2 of 3"))
            onNode(hasText("IMG_2042.jpg")).assertExists()
        }

    @Test
    fun shareAndDownloadOriginalTakeTheImageShown() =
        runComposeUiTest {
            showFiles()
            onNode(hasContentDescription("Open IMG_2040.jpg")).performClick()
            waitFor(hasText("3 of 3"))

            onNode(hasContentDescription("Share") and hasRole(Role.Button)).performClick()
            onNode(hasContentDescription("Download original") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("p3"), shared.map { it.id })
            assertEquals(listOf("p3"), downloaded.map { it.id })
        }

    @Test
    fun backAndCloseCloseTheViewer() =
        runComposeUiTest {
            showFiles()
            onNode(hasContentDescription("Open IMG_2041.jpg")).performClick()
            waitFor(position)

            runOnUiThread { back.press() }
            waitForGone(position)

            onNode(hasContentDescription("Open IMG_2041.jpg")).performClick()
            waitFor(position)
            onNode(hasContentDescription("Close") and hasRole(Role.Button)).performClick()
            waitForGone(position)
            onNode(hasText("Pool photos from Saturday")).assertExists()
        }

    @Test
    fun aFileRowShowsItsNameAndSizeAndDownloadsIt() =
        runComposeUiTest {
            showFiles()
            val row = hasText("swimming-timetable.pdf") and hasText("240 KB") and hasClickAction()

            onNode(row).performClick()

            assertEquals(listOf("d1"), downloaded.map { it.id })
        }

    @Test
    fun aVideoDownloadsItsOriginal() =
        runComposeUiTest {
            showFiles()

            onNode(hasContentDescription("Video VID_2043.mp4") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("v1"), downloaded.map { it.id })
            onNode(hasText("1 of 1")).assertDoesNotExist()
        }

    @Test
    fun aSavedFileSaysSoInASnackbar() =
        runComposeUiTest {
            val repository = FakeChatRepository()
            repository.conversationState(GENERAL).value = MessageFilesFixture.uiState().conversation
            repository.messagesState(GENERAL).value = LoadState.Content(MessageFilesFixture.conversationMessages, LOADED_AT)
            val fileTransfers = FakeFileTransfers()
            val clock =
                object : Clock {
                    override fun now(): Instant = ChatStates.NOW
                }
            val model =
                ConversationViewModel(
                    GENERAL,
                    repository,
                    ChatDrafts(),
                    TypingStore(CoroutineScope(UnconfinedTestDispatcher())),
                    FakeUploadQueue(),
                    fileTransfers,
                    clock,
                )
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
