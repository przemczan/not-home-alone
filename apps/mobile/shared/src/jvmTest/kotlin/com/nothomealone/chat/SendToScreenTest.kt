package com.nothomealone.chat

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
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
import com.nothomealone.chat.data.LastUsedChat
import com.nothomealone.chat.share.ShareInbox
import com.nothomealone.chat.share.SharedContent
import com.nothomealone.chat.ui.share.ChatAccess
import com.nothomealone.chat.ui.share.SendToScreen
import com.nothomealone.chat.ui.share.SendToViewModel
import com.nothomealone.chat.upload.FileMessages
import com.nothomealone.files.upload.FakeUploadFileStore
import com.nothomealone.files.upload.FakeUploadQueue
import com.nothomealone.files.upload.PickedFile
import com.nothomealone.files.upload.UploadState
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.CoroutineScope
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

/** Send to's own behaviour, on [SendToScreen] wired to its view model over fakes. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class SendToScreenTest {
    private val repository = FakeChatRepository()
    private val queue = FakeUploadQueue()
    private val fileMessages = FileMessages(repository, queue, CoroutineScope(UnconfinedTestDispatcher()))
    private val inbox = ShareInbox()
    private val access = MutableStateFlow(ChatAccess.Allowed)
    private val back = SystemBack()
    private val navigator = FakeShellNavigator()
    private val lastUsedChat = LastUsedChat().apply { onUsed(GENERAL) }
    private val photo = PickedFile("content://photos/IMG_2077.jpg")
    private val send = hasContentDescription("Send") and hasRole(Role.Button)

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
        val model = SendToViewModel(inbox, repository, fileMessages, FakeUploadFileStore(), lastUsedChat, access)
        setContent { back.Provide { NhaTheme { SendToScreen(navigator = navigator, viewModel = model) } } }
        waitFor(hasText("Send to a chat") and isHeading())
    }

    private fun choice(name: String) = hasText(name) and hasRole(Role.Button)

    @Test
    fun whatIsComingIsCountedOverTheChats() =
        runComposeUiTest {
            showSendTo(SharedContent(listOf(photo, photo), null))

            onNode(hasText("2 photos · 4.8 MB")).assertExists()
            onNode(hasContentDescription("2 photos")).assertExists()
            onNode(choice("General")).assertIsSelected()
            onNode(choice("Tomek")).assertIsNotSelected()
        }

    @Test
    fun sendingToThePickedChatOpensItAndTheFilesGoOnThere() =
        runComposeUiTest {
            showSendTo(SharedContent(listOf(photo), null))

            onNode(choice("Tomek")).performClick()
            waitForIdle()
            onNode(choice("Tomek")).assertIsSelected()
            onNode(hasSetTextAction()).performTextReplacement("From the pool")
            onNode(send).performClick()
            waitForIdle()

            assertEquals(listOf("add $DM_TOMEK ${photo.uri}"), queue.calls)
            assertEquals(listOf("back", "module ${ModuleKeys.CHAT}", "push ${ConversationRoute(DM_TOMEK)}"), navigator.went)
            queue.setState("u1", UploadState.Uploaded("f1"))
            assertEquals("postMessage $DM_TOMEK From the pool files=f1", repository.calls.last())
        }

    @Test
    fun sharedTextStartsTheMessageAndIsPosted() =
        runComposeUiTest {
            showSendTo(SharedContent.of(emptyList(), "https://family.example/recipe")!!)

            onNode(hasText("Text") and hasText("https://family.example/recipe")).assertExists()
            onNode(hasSetTextAction() and hasText("https://family.example/recipe")).assertExists()
            onNode(send).performClick()
            waitForIdle()

            assertEquals(listOf("postMessage $GENERAL https://family.example/recipe"), repository.calls)
        }

    @Test
    fun theCrossAndBothBacksDropTheShareAndLeave() =
        runComposeUiTest {
            val share = SharedContent(listOf(photo), null)
            showSendTo(share)
            val leave =
                listOf<ComposeUiTest.() -> Unit>(
                    { onNode(hasContentDescription("Close") and hasRole(Role.Button)).performClick() },
                    { onNode(hasContentDescription("Back") and hasRole(Role.Button)).performClick() },
                    { runOnUiThread { back.press() } },
                )

            leave.forEach { act ->
                inbox.deliver(share)
                waitForIdle()
                act()
                waitForIdle()
                assertNull(inbox.pending.value)
            }

            assertEquals(List(leave.size) { "back" }, navigator.went)
            assertEquals(emptyList(), queue.calls)
        }

    @Test
    fun withChatOffOrViewOnlyThereIsNowhereToSendButToday() =
        runComposeUiTest {
            access.value = ChatAccess.Unavailable
            showSendTo(SharedContent(listOf(photo), null))

            waitFor(hasText("Chat isn't open to you"))
            onNode(choice("General")).assertDoesNotExist()
            onNode(send).assertDoesNotExist()
            onNode(hasText("Go to Today") and hasRole(Role.Button)).performClick()
            waitForIdle()

            assertNull(inbox.pending.value)
            assertEquals(listOf("back", "link /"), navigator.went)
        }
}
