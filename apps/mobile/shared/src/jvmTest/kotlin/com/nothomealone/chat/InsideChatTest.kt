package com.nothomealone.chat

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.admin.MemberRoute
import com.nothomealone.chat.ChatStates.DM_TOMEK
import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.ChatStates.JAN
import com.nothomealone.chat.ChatStates.PARENTS
import com.nothomealone.chat.ChatStates.TOMEK
import com.nothomealone.chat.data.AttachRequests
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageFileKind
import com.nothomealone.chat.data.MessageJumps
import com.nothomealone.chat.data.Pin
import com.nothomealone.chat.ui.ConversationActions
import com.nothomealone.chat.ui.ConversationPanel
import com.nothomealone.chat.ui.conversationLinksTo
import com.nothomealone.chat.ui.conversationPanel
import com.nothomealone.chat.ui.files.ConversationFilesScreen
import com.nothomealone.chat.ui.files.ConversationFilesViewModel
import com.nothomealone.chat.ui.members.ConversationMembersScreen
import com.nothomealone.chat.ui.members.ConversationMembersViewModel
import com.nothomealone.chat.ui.pins.ConversationPinsScreen
import com.nothomealone.chat.ui.pins.ConversationPinsViewModel
import com.nothomealone.chat.ui.search.ConversationSearchScreen
import com.nothomealone.chat.ui.search.ConversationSearchViewModel
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.files.FakeFileTransfers
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** The screens inside one chat, each wired to its view model over a fake repository, up to where they lead. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class InsideChatTest {
    private val repository = FakeChatRepository()
    private val offlineState = OfflineState(JvmNetworkMonitor(), ConversationFixture.ChatClock)
    private val jumps = MessageJumps()
    private val attachRequests = AttachRequests()
    private val fileTransfers = FakeFileTransfers()
    private val overTheChat = FakeShellNavigator(beneath = listOf(ConversationRoute(GENERAL)))
    private val dispatcher = UnconfinedTestDispatcher()

    @BeforeTest
    fun setMain() {
        TestImages.install()
        // The view models' changes apply at once on the test's thread.
        Dispatchers.setMain(dispatcher)
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    private fun labelled(label: String) = hasContentDescription(label) and hasRole(Role.Button)

    private fun ComposeUiTest.show(content: @Composable () -> Unit) {
        setContent { NhaTheme { content() } }
        waitForIdle()
    }

    private fun ComposeUiTest.tap(matcher: SemanticsMatcher) {
        waitFor(matcher)
        onNode(matcher).performClick()
        waitForIdle()
    }

    private fun ComposeUiTest.type(text: String) {
        onNode(hasSetTextAction()).performTextInput(text)
        waitForIdle()
        // The search waits for a pause in typing.
        dispatcher.scheduler.advanceTimeBy(1_000)
        waitForIdle()
    }

    private fun askedFor(): String? = runBlocking { jumps.requestedIn(GENERAL).first() }

    private fun send(vararg messages: Message) {
        repository.messagesState(GENERAL).value = LoadState.Content(ConversationMessages(messages.toList(), hasOlder = false), LOADED_AT)
    }

    private fun ComposeUiTest.showSearch(navigator: FakeShellNavigator) {
        val model = ConversationSearchViewModel(GENERAL, repository, jumps, offlineState, ConversationFixture.ChatClock)
        show { ConversationSearchScreen(GENERAL, navigator, model) }
    }

    private fun ComposeUiTest.showFiles(navigator: FakeShellNavigator = overTheChat) {
        val clock = ConversationFixture.ChatClock
        val model = ConversationFilesViewModel(GENERAL, repository, fileTransfers, jumps, attachRequests, offlineState, clock)
        show { ConversationFilesScreen(GENERAL, navigator, model) }
    }

    private fun ComposeUiTest.showPins() {
        val model = ConversationPinsViewModel(GENERAL, repository, fileTransfers, jumps, offlineState, ConversationFixture.ChatClock)
        show { ConversationPinsScreen(GENERAL, overTheChat, model) }
    }

    private fun ComposeUiTest.showMembers(
        conversationId: String,
        navigator: FakeShellNavigator,
        mayOpenPages: Boolean = false,
    ) {
        val model = ConversationMembersViewModel(conversationId, repository, AppScope(Dispatchers.Main), offlineState, flowOf(mayOpenPages))
        show { ConversationMembersScreen(conversationId, navigator, model) }
    }

    @Test
    fun aMessageOrAFileFoundIsShownInTheChatBeneath() =
        runComposeUiTest {
            showSearch(overTheChat)

            onNode(hasSetTextAction()).assertIsFocused()
            type("cat")
            waitFor(hasText("1 file"))
            tap(button("cat.jpg"))
            assertEquals("g4", askedFor())

            onNode(hasSetTextAction()).performTextClearance()
            type("pick")
            waitFor(hasText("1 message"))
            tap(button("Who's picking up Ola today?"))
            assertEquals("g1", askedFor())

            val back = "back to ${ConversationRoute(GENERAL)}"
            assertEquals(listOf(back, back), overTheChat.went)
        }

    @Test
    fun aResultOpensTheChatWhenTheSearchCameFromTheChats() =
        runComposeUiTest {
            val overTheChats = FakeShellNavigator(beneath = listOf(ConversationsRoute))
            showSearch(overTheChats)

            type("pick")
            tap(button("Who's picking up Ola today?"))

            assertEquals(listOf("push ${ConversationRoute(GENERAL)}"), overTheChats.went)
        }

    private val pictures = List(8) { ChatStates.photo("p$it", "IMG_$it.jpg") }
    private val documents = List(7) { ChatStates.file("d$it", "Bill $it.pdf", MessageFileKind.File, "application/pdf") }

    @Test
    fun theOtherFilesAreRowsUnderAFoldedGridAndLoadOnAsTheyAreScrolled() =
        runComposeUiTest {
            repository.filesPageSize = 5
            send(ChatStates.message("m1", TOMEK, "", "2026-12-15T10:00:00Z", files = pictures + documents))
            showFiles()

            waitFor(hasText("General · 15 files"))
            onNode(hasScrollToNodeAction()).performScrollToNode(button("Bill 6.pdf"))
            tap(button("Bill 6.pdf"))

            assertEquals(listOf("${ChatStates.FILES}/d6"), fileTransfers.saved)
            assertEquals(1, repository.calls.count { it == "files $GENERAL PhotosAndVideos" })
        }

    @Test
    fun theWholeGridLoadsOnAndAPictureOpensInTheViewerAmongAllOfThem() =
        runComposeUiTest {
            repository.filesPageSize = 5
            send(ChatStates.message("m1", TOMEK, "", "2026-12-15T10:00:00Z", files = pictures))
            showFiles()

            tap(hasText("All 8"))
            onNode(hasScrollToNodeAction()).performScrollToNode(labelled("Open IMG_7.jpg"))
            tap(labelled("Open IMG_7.jpg"))

            waitFor(hasText("8 of 8", substring = true))
        }

    @Test
    fun aChatWithoutFilesSendsTheFirstFromItsAttachPanel() =
        runComposeUiTest {
            send()
            showFiles()

            tap(button("Send a file"))

            assertTrue(runBlocking { attachRequests.requestedIn(GENERAL).first() })
            assertEquals(listOf("back to ${ConversationRoute(GENERAL)}"), overTheChat.went)
        }

    @Test
    fun aPictureFromTheFilesIsShownInTheChat() =
        runDesktopComposeUiTest(width = 360, height = 780) {
            send(ChatStates.message("m1", TOMEK, "", "2026-12-16T09:00:00Z", files = listOf(ChatStates.photo("p1", "IMG_1.jpg"))))
            showFiles()

            tap(labelled("Open IMG_1.jpg"))
            waitFor(hasText("Today at 09:00"))
            tap(labelled("More options"))
            // The wide button's act isn't repeated among the options.
            onNode(button("Save the original")).assertExists()
            onAllNodes(button("Show it in the chat")).assertCountEquals(1)
            tap(labelled("Close"))
            tap(button("Show it in the chat"))

            assertEquals("m1", askedFor())
            assertEquals(listOf("back to ${ConversationRoute(GENERAL)}"), overTheChat.went)
        }

    private fun showPinned(vararg pins: Pin) {
        send(*pins.map { it.message }.toTypedArray())
        repository.pinsState(GENERAL).value = LoadState.Content(pins.toList(), LOADED_AT)
    }

    private fun ComposeUiTest.openPin(pin: Pin) {
        waitFor(hasText(pin.message.text))
        onNode(hasText(pin.message.text)).performTouchInput { click() }
        waitFor(button("Copy the text"))
    }

    @Test
    fun aPinIsFoundByItsTextAndShownInTheChatAndUnpinnedOnlyByWhoMay() =
        runComposeUiTest {
            val (list, wifi) = InsideChatFixture.pins
            val fixed = wifi.copy(message = wifi.message.copy(can = wifi.message.can.copy(pin = false)))
            showPinned(list, fixed)
            showPins()

            type("wi-fi")
            onNode(hasText(list.message.text)).assertDoesNotExist()
            openPin(fixed)
            onNode(button("Unpin")).assertDoesNotExist()
            tap(button("Show it in the chat"))

            assertEquals(fixed.message.id, askedFor())
            assertEquals(listOf("back to ${ConversationRoute(GENERAL)}"), overTheChat.went)
        }

    @Test
    fun anUnpinnedMessageLeavesTheList() =
        runComposeUiTest {
            val list = InsideChatFixture.pins.first()
            showPinned(list)
            showPins()

            openPin(list)
            tap(button("Unpin"))

            assertEquals("setPinned $GENERAL ${list.message.id} false", repository.calls.last())
            waitFor(hasText("Nothing pinned yet"))
        }

    @Test
    fun someoneFoundWhoIsNotInTheChatIsPickedToBeAdded() =
        runComposeUiTest {
            showMembers(PARENTS, overTheChat)

            waitFor(hasText("Parents · 2 members"))
            onNode(hasText("Anna (you)") and hasText("Made this room")).assertExists()
            type("ja")
            tap(button("Jan"))
            // Picked already, over what the others will be able to read.
            waitFor(hasText("They can read everything already written"))
            onNode(button("Jan")).assertIsSelected()
            tap(button("Add to the chat"))
            assertEquals("addMembers $PARENTS $JAN", repository.calls.last())
            waitFor(hasText("Parents · 3 members"))
        }

    @Test
    fun aMemberFoundOpensTheirDirectMessage() =
        runComposeUiTest {
            val navigator = FakeShellNavigator()
            showMembers(PARENTS, navigator)

            type("tom")
            onAllNodes(button("Tomek")).onLast().performClick()
            waitForIdle()
            assertEquals("openDirectMessage $TOMEK", repository.calls.last())
            assertEquals(listOf("push ${ConversationRoute(DM_TOMEK)}"), navigator.went)
        }

    @Test
    fun whoMaySeeMembersPagesOpensThemAndNobodyIsAddedToGeneral() =
        runComposeUiTest {
            showMembers(GENERAL, overTheChat, mayOpenPages = true)

            waitFor(hasText("General · everyone in the family"))
            onNode(labelled("Add members")).assertDoesNotExist()
            onNode(labelled("More options")).assertDoesNotExist()
            tap(button("Tomek"))

            assertEquals(listOf("push ${MemberRoute(TOMEK)}"), overTheChat.went)
        }

    @Test
    fun whoMayOnlyReadChatOpensNoDirectMessageFromTheMembers() =
        runComposeUiTest {
            val general = ChatStates.general()
            repository.conversationState(GENERAL).value =
                LoadState.Content(general.copy(can = general.can.copy(post = false)), LOADED_AT)
            showMembers(GENERAL, overTheChat)

            waitFor(hasText("Tomek"))
            onNode(button("Tomek")).assertDoesNotExist()
        }

    @Test
    fun leavingFromTheMembersGoesBackPastTheChat() =
        runComposeUiTest {
            val navigator = FakeShellNavigator(beneath = listOf(ConversationRoute(PARENTS)))
            showMembers(PARENTS, navigator)

            tap(labelled("More options"))
            tap(button("Leave the chat"))
            waitFor(hasText("Leave Parents?"))
            tap(button("Leave the chat"))

            assertEquals(listOf("back to ${ConversationRoute(PARENTS)}", "back"), navigator.went)
        }

    @Test
    fun theOptionsLeadToTheScreensOfTheChat() =
        runComposeUiTest {
            val navigator = FakeShellNavigator()
            val parents = ChatStates.conversations.first { it.id == PARENTS }
            show {
                val options =
                    conversationPanel(
                        panel = ConversationPanel.Options,
                        conversation = parents,
                        name = "Parents",
                        others = emptyList(),
                        needsConnection = false,
                        actions = ConversationActions(),
                        links = conversationLinksTo(navigator),
                        onPanel = {},
                    )
                Column { options.content(this) }
            }

            listOf("Search", "Pinned", "Files", "Members").forEach { onNode(button(it)).performClick() }

            val routes =
                listOf(
                    ConversationSearchRoute(PARENTS),
                    ConversationPinsRoute(PARENTS),
                    ConversationFilesRoute(PARENTS),
                    ConversationMembersRoute(PARENTS),
                )
            assertEquals(routes.map { "push $it" }, navigator.went)
        }
}
