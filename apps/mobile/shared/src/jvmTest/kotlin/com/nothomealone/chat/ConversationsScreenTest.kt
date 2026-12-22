package com.nothomealone.chat

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.chat.ChatStates.OLA
import com.nothomealone.chat.ChatStates.TOMEK
import com.nothomealone.chat.ui.ConversationActions
import com.nothomealone.chat.ui.ConversationsActions
import com.nothomealone.chat.ui.ConversationsContent
import com.nothomealone.chat.ui.ConversationsUiState
import com.nothomealone.chat.ui.NewConversationActions
import com.nothomealone.shell.LocalMainTabs
import com.nothomealone.shell.MainTabs
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals

/** The chats screen's own behaviour, on [ConversationsContent] with a fixed state. */
@OptIn(ExperimentalTestApi::class)
class ConversationsScreenTest {
    private val events = mutableListOf<String>()
    private val newChat = hasContentDescription("New chat") and hasRole(Role.Button)

    private fun ComposeUiTest.showChats(uiState: ConversationsUiState = ChatStates.listState()) {
        setContent {
            NhaTheme {
                CompositionLocalProvider(LocalMainTabs provides MainTabs(emptyList(), more = null)) {
                    ConversationsContent(
                        uiState = uiState,
                        now = ChatStates.NOW,
                        timeZone = TimeZone.UTC,
                        snackbar = rememberSnackbarHostState(),
                        actions =
                            ConversationsActions(
                                onOpen = { events += "open $it" },
                                onSearchMessages = { events += "search $it" },
                                conversation = ConversationActions(onLeave = { events += "leave ${it.id}" }),
                                new =
                                    NewConversationActions(
                                        onCreateRoom = { events += "room $it" },
                                        onCreatePrivateRoom = { name, ids -> events += "private $name ${ids.joinToString(",")}" },
                                        onOpenDirectMessage = { events += "direct $it" },
                                    ),
                            ),
                    )
                }
            }
        }
        waitForIdle()
    }

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.tap(text: String) {
        onNode(button(text)).performClick()
        waitForIdle()
    }

    private fun ComposeUiTest.type(text: String) {
        onNode(hasSetTextAction()).performTextInput(text)
        waitForIdle()
    }

    private fun ComposeUiTest.pickFilter(name: String) {
        onNode(hasContentDescription("More options")).performClick()
        waitFor(button("Chat notifications"))
        tap(name)
    }

    private fun ComposeUiTest.assertGone(vararg texts: String) = texts.forEach { onNode(hasText(it)).assertDoesNotExist() }

    private fun ComposeUiTest.top(name: String) = onNode(button(name)).fetchSemanticsNode().boundsInRoot.top

    @Test
    fun generalComesFirstThenTheLatestMessageEachWithItsPreviewTimeAndCount() =
        runComposeUiTest {
            showChats()

            onNode(hasText("3 unread in 2 chats")).assertExists()
            val order = listOf("General", "Jan's birthday", "Tomek", "Parents", "Ola", "Jan").map { top(it) }
            assertEquals(order.sorted(), order)
            onNode(button("General") and hasText("Jan: @Anna can Kuba come over after school?") and hasText("09:15")).assertExists()
            onNode(button("Jan's birthday") and hasContentDescription("2 unread")).assertExists()
            // In a direct message the row's name says who wrote.
            onNode(button("Ola") and hasText("Thank you mama!") and hasText("Sun")).assertExists()

            tap("Parents")
            assertEquals(listOf("open ${ChatStates.PARENTS}"), events)
        }

    @Test
    fun aFilterShowsAsAChipUntilItIsTakenOff() =
        runComposeUiTest {
            showChats()

            pickFilter("Unread")
            onNode(button("Jan's birthday")).assertExists()
            assertGone("Parents", "Tomek")

            pickFilter("People")
            onNode(button("Tomek")).assertExists()
            assertGone("General", "Parents")
            onNode(hasContentDescription("More options")).performClick()
            waitFor(button("Chat notifications"))
            onNode(button("People")).assertIsSelected()
            tap("Rooms")
            onNode(button("Parents")).assertExists()
            assertGone("Tomek")

            onNode(hasContentDescription("Remove the filter Rooms only")).performClick()
            waitFor(button("Tomek"))
        }

    @Test
    fun withNothingUnreadTheFilterSaysHowToSeeEveryChat() =
        runComposeUiTest {
            showChats(ChatStates.listState(conversations = ChatStates.conversations.map { it.copy(unreadCount = 0) }))

            pickFilter("Unread")
            onNode(hasText("Nothing unread") and isHeading()).assertExists()
            onNode(hasText("New messages show here. Take the filter off to see every chat.")).assertExists()
        }

    @Test
    fun typingFindsAChatSearchesMessagesOrStartsARoom() =
        runComposeUiTest {
            showChats()

            type("jan")
            waitFor(button("Make a room called “jan”"))
            onNode(button("Jan's birthday")).assertExists()
            onNode(button("Jan")).assertExists()
            assertGone("Parents")
            tap("Search messages for “jan”")
            assertEquals(listOf("search jan"), events)

            // The name goes into the form, which asks who sees the room before it is made.
            type("Ski trip")
            waitFor(button("Make a room called “Ski trip”"))
            tap("Make a room called “Ski trip”")
            waitFor(hasText("Who sees it"))
            onNode(hasText("Everyone")).performClick()
            tap("Make the room")
            assertEquals("room Ski trip", events.last())
        }

    @Test
    fun aRoomIsPrivateUnlessEveryoneIsPicked() =
        runComposeUiTest {
            showChats()

            onNode(newChat).performClick()
            waitFor(button("Make a room"))
            tap("Make a room")
            waitFor(hasText("Who sees it"))
            type("Surprise")
            onNode(button("Make the room")).assertIsNotEnabled()
            tap("Tomek")
            tap("Ola")
            onNode(hasText("2 picked")).assertExists()

            // What is filled in isn't lost by a stray tap on the cross.
            onNode(hasContentDescription("Close")).performClick()
            waitFor(hasText("Discard your changes?"))
            onNode(hasContentDescription("Close")).performClick()
            waitFor(button("Make the room"))
            tap("Make the room")
            assertEquals(listOf("private Surprise $TOMEK,$OLA"), events)
        }

    @Test
    fun aPersonPickedInNewChatOpensTheirDirectMessage() =
        runComposeUiTest {
            // Nobody but the family's active others, never the member themselves.
            showChats(ChatStates.listState(conversations = listOf(ChatStates.general())))

            onNode(newChat).performClick()
            waitFor(button("Ola"))
            assertGone("Anna", "Grandma")
            tap("Ola")
            assertEquals(listOf("direct $OLA"), events)
        }

    @Test
    fun holdingAChatOpensItsOptions() =
        runComposeUiTest {
            showChats()

            onNode(button("Parents")).performTouchInput { longClick() }
            waitFor(button("Leave the chat"))
            tap("Leave the chat")
            waitFor(hasText("Leave Parents?"))
            assertEquals(emptyList(), events)
            tap("Leave the chat")
            assertEquals(listOf("leave ${ChatStates.PARENTS}"), events)
        }

    @Test
    fun aViewOnlyMemberFindsButStartsNothing() =
        runComposeUiTest {
            showChats(ChatStates.listState(mayStart = false))

            onNode(newChat).assertDoesNotExist()
            onNode(hasSetTextAction() and hasContentDescription("Find a chat")).assertExists()
            type("ján")
            waitFor(button("Search messages for “ján”"))
            // Found whatever the accent.
            onNode(button("Jan")).assertExists()
            assertGone("Make a room called “ján”")
        }

    @Test
    fun offlineOnlyFindingAChatIsLeft() =
        runComposeUiTest {
            showChats(ChatStates.listState().copy(offline = true))

            onNode(newChat).assertDoesNotExist()
            type("zoo")
            waitFor(hasText("No rooms or people match “zoo”."))
            assertGone("Search messages for “zoo”", "Make a room called “zoo”")
        }
}
