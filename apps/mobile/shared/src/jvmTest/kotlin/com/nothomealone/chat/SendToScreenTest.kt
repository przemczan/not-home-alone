package com.nothomealone.chat

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.chat.ChatStates.DM_TOMEK
import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.data.ChatDrafts
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.share.ShareInbox
import com.nothomealone.chat.share.SharedContent
import com.nothomealone.chat.ui.share.ChatAccess
import com.nothomealone.chat.ui.share.SendToScreen
import com.nothomealone.chat.ui.share.SendToViewModel
import com.nothomealone.chat.upload.PickedFile
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.mentions.MentionValue
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Send to's own behaviour (design 7.8), on [SendToScreen] wired to its view model over fakes. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class SendToScreenTest {
    private val repository = FakeChatRepository()
    private val drafts = ChatDrafts()
    private val queue = FakeUploadQueue()
    private val inbox = ShareInbox()
    private val access = MutableStateFlow(ChatAccess.Allowed)
    private val back = SystemBack()
    private val navigation = mutableListOf<String>()

    private val navigator =
        object : ShellNavigator {
            override fun push(route: Any) {
                navigation += "push $route"
            }

            override fun back() {
                navigation += "back"
            }

            override fun openModule(moduleKey: String) {
                navigation += "module $moduleKey"
            }

            override fun openNotifications() {}

            override fun openLink(path: String) {}
        }

    private val photo = PickedFile("content://photos/IMG_2077.jpg")
    private val send = hasText("Send") and hasRole(Role.Button)

    @BeforeTest
    fun setMain() {
        // The view model's changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun ComposeUiTest.showSendTo(share: SharedContent) {
        inbox.deliver(share)
        val model = SendToViewModel(inbox, repository, drafts, queue, FakeUploadFileStore(), access)
        setContent { back.Provide { NhaTheme { SendToScreen(navigator = navigator, viewModel = model) } } }
        waitFor(hasText("Share") and isHeading())
    }

    private fun choice(name: String) = hasText(name) and hasRole(Role.RadioButton)

    @Test
    fun oneFileShowsItsNameKindAndSizeOverTheConversationsGeneralFirst() =
        runComposeUiTest {
            showSendTo(SharedContent(listOf(photo), null))

            onNode(hasText("IMG_2077.jpg")).assertExists()
            onNode(hasText("Photo · 2.4 MB")).assertExists()
            onNode(hasText("SEND TO") and isHeading()).assertExists()
            val tops =
                listOf("General", "Jan's birthday", "Tomek", "Parents", "Ola", "Jan").map {
                    onNode(choice(it)).fetchSemanticsNode().boundsInRoot.top
                }
            assertEquals(tops.sorted(), tops)
            onNode(send).assertIsNotEnabled()
        }

    @Test
    fun severalFilesShowTheirCount() =
        runComposeUiTest {
            showSendTo(SharedContent(listOf(photo, PickedFile("content://photos/VID_2078.mp4")), null))

            onNode(hasText("2 files")).assertExists()
            onNode(hasText("4.8 MB")).assertExists()
        }

    @Test
    fun choosingAConversationAndSendingQueuesTheFileAndOpensItAtTheChatTab() =
        runComposeUiTest {
            showSendTo(SharedContent(listOf(photo), null))

            onNode(choice("General")).performClick()
            waitForIdle()
            onNode(choice("General")).assertIsSelected()
            onNode(choice("Tomek")).assertIsNotSelected()
            onNode(hasSetTextAction()).performTextReplacement("From the pool")
            onNode(send).assertIsEnabled().performClick()
            waitForIdle()

            assertEquals(listOf("add $GENERAL ${photo.uri}"), queue.calls)
            assertEquals(ComposerDraft(value = MentionValue("From the pool"), sendWhenUploaded = true), drafts.draftOf(GENERAL))
            assertEquals(listOf("back", "module ${ModuleKeys.CHAT}", "push ${ConversationRoute(GENERAL)}"), navigation)
        }

    @Test
    fun sharedTextStartsTheMessageAndIsPosted() =
        runComposeUiTest {
            showSendTo(SharedContent.of(emptyList(), "https://family.example/recipe")!!)

            onNode(hasText("Text")).assertExists()
            onNode(hasSetTextAction() and hasText("https://family.example/recipe")).assertExists()
            onNode(choice("Tomek")).performClick()
            waitForIdle()
            onNode(send).performClick()
            waitForIdle()

            assertEquals(listOf("postMessage $DM_TOMEK https://family.example/recipe"), repository.calls)
            assertEquals("push ${ConversationRoute(DM_TOMEK)}", navigation.last())
        }

    @Test
    fun closeAndBackDropTheShareAndLeave() =
        runComposeUiTest {
            showSendTo(SharedContent(listOf(photo), null))

            onNode(hasContentDescription("Close") and hasRole(Role.Button)).performClick()
            waitForIdle()
            assertNull(inbox.pending.value)
            assertEquals(listOf("back"), navigation)

            inbox.deliver(SharedContent(listOf(photo), null))
            runOnUiThread { back.press() }
            waitForIdle()
            assertNull(inbox.pending.value)
            assertEquals(listOf("back", "back"), navigation)
            assertEquals(emptyList(), queue.calls)
        }

    @Test
    fun withChatOffOrViewOnlyThereIsNowhereToSend() =
        runComposeUiTest {
            access.value = ChatAccess.Unavailable
            showSendTo(SharedContent(listOf(photo), null))

            onNode(hasText("Chat isn't available to you, so there's nowhere to send this.")).assertExists()
            onNode(choice("General")).assertDoesNotExist()
            onNode(send).assertDoesNotExist()
            onNode(hasText("IMG_2077.jpg")).assertExists()
        }
}
