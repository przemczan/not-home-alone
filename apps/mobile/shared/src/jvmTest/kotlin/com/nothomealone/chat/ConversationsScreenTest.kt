package com.nothomealone.chat

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onLast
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
import com.nothomealone.shell.LocalShellChrome
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals

/** The conversations screen's own behaviour (design 7.1), on [ConversationsContent] with a fixed state. */
@OptIn(ExperimentalTestApi::class)
class ConversationsScreenTest {
    private val events = mutableListOf<String>()
    private val newConversation = hasContentDescription("New conversation") and hasRole(Role.Button)

    private fun ComposeUiTest.showList(uiState: ConversationsUiState = ChatStates.listState()) {
        setContent {
            NhaTheme {
                CompositionLocalProvider(LocalShellChrome provides ChatStates.chrome) {
                    ConversationsContent(
                        uiState = uiState,
                        now = ChatStates.NOW,
                        timeZone = TimeZone.UTC,
                        snackbar = rememberSnackbarHostState(),
                        actions =
                            ConversationsActions(
                                onOpen = { events += "open $it" },
                                conversation =
                                    ConversationActions(
                                        onRename = { conversation, name -> events += "rename ${conversation.id} $name" },
                                        onAddMembers = { conversation, ids -> events += "add ${conversation.id} ${ids.joinToString(",")}" },
                                        onLeave = { events += "leave ${it.id}" },
                                        onDelete = { events += "delete ${it.id}" },
                                    ),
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

    private fun row(name: String) = hasText(name) and hasRole(Role.Button)

    private fun ComposeUiTest.longPress(name: String) {
        onNode(row(name)).performTouchInput { longClick() }
        waitForIdle()
    }

    private fun ComposeUiTest.openActions(name: String) {
        longPress(name)
        waitFor(hasText(name) and isHeading())
        waitForIdle()
    }

    private fun ComposeUiTest.top(name: String) = onNode(row(name)).fetchSemanticsNode().boundsInRoot.top

    private fun ComposeUiTest.tap(text: String) {
        onAllNodes(hasText(text) and hasRole(Role.Button)).onLast().performClick()
        waitForIdle()
    }

    @Test
    fun generalComesFirstThenTheLatestMessageEachWithItsPreviewAndTime() =
        runComposeUiTest {
            showList()

            val order = listOf("General", "Jan's birthday", "Tomek", "Parents", "Ola", "Jan").map { top(it) }
            assertEquals(order.sorted(), order)
            onNode(hasText("Jan: @Anna can Kuba come over after school?")).assertExists()
            onNode(hasText("You: Yes, the red one. See you at 19:00")).assertExists()
            listOf("09:15", "Yesterday", "Sun", "2 December").forEach { onNode(hasText(it)).assertExists() }

            onNode(row("Parents")).performClick()
            assertEquals(listOf("open ${ChatStates.PARENTS}"), events)
        }

    @Test
    fun aFilesOnlyMessageSaysHowManyFiles() =
        runComposeUiTest {
            val last = ChatStates.last(OLA, "", "2026-12-16T09:00:00Z", fileCount = 2)
            val files = ChatStates.directMessage("files", OLA, last, unread = 120)
            showList(ChatStates.listState(conversations = listOf(files)))

            onNode(hasText("Ola: 2 files")).assertExists()
            // The count reads out whole; "99+" is what it shows.
            onNode(hasText("99+"), useUnmergedTree = true).assertExists()
        }

    @Test
    fun theActionsSheetShowsOnlyWhatTheServerAllows() =
        runComposeUiTest {
            showList()

            // General and a direct message: nothing to do, so a long-press opens no sheet.
            longPress("General")
            onNode(hasText("General") and isHeading()).assertDoesNotExist()
            listOf("Rename", "Leave", "Delete").forEach { onNode(hasText(it)).assertDoesNotExist() }
            events.clear()

            // A private room the member made: everything.
            openActions("Parents")
            listOf("Rename", "Add members", "Leave", "Delete").forEach { onNode(hasText(it) and hasRole(Role.Button)).assertExists() }
            tap("Leave")
            waitFor(hasText("Leave this room?"))
            tap("Cancel")
            onNode(hasText("Leave this room?")).assertDoesNotExist()

            // A family room the member made: rename and delete alone.
            openActions("Jan's birthday")
            onNode(hasText("Rename") and hasRole(Role.Button)).assertExists()
            onNode(hasText("Delete") and hasRole(Role.Button)).assertExists()
            onNode(hasText("Leave") and hasRole(Role.Button)).assertDoesNotExist()
            onNode(hasText("Add members") and hasRole(Role.Button)).assertDoesNotExist()
            assertEquals(emptyList(), events)
        }

    @Test
    fun deleteAsksFirst() =
        runComposeUiTest {
            showList()

            openActions("Jan's birthday")
            tap("Delete")
            waitFor(hasText("Delete this room?"))
            assertEquals(emptyList(), events)

            // The dialog's Delete, composed after the sheet's.
            tap("Delete")
            assertEquals(listOf("delete ${ChatStates.BIRTHDAY}"), events)
        }

    @Test
    fun renamingNeedsANameAndAddingOffersOnlyThoseNotIn() =
        runComposeUiTest {
            showList()

            openActions("Parents")
            tap("Rename")
            waitFor(hasText("Rename the room"))
            onNode(hasSetTextAction()).performTextInput(" again")
            tap("Save")
            assertEquals(listOf("rename ${ChatStates.PARENTS} Parents again"), events)

            openActions("Parents")
            tap("Add members")
            waitFor(hasText("Add members") and isHeading())
            // Anna and Tomek are in it already.
            onNode(hasText("Tomek") and hasRole(Role.Checkbox)).assertDoesNotExist()
            tap("Add")
            waitFor(hasText("Pick at least one member."))
            onNode(hasText("Ola") and hasRole(Role.Checkbox)).performClick()
            tap("Add")
            assertEquals("add ${ChatStates.PARENTS} $OLA", events.last())
        }

    @Test
    fun aRoomNeedsAName() =
        runComposeUiTest {
            showList()

            onNode(newConversation).performClick()
            waitFor(hasText("Direct message"))
            tap("Room")
            waitFor(hasText("New room") and isHeading())
            tap("Create")
            waitFor(hasText("Give the room a name."))

            onNode(hasSetTextAction()).performTextInput("Holidays")
            tap("Create")
            assertEquals(listOf("room Holidays"), events)
        }

    @Test
    fun aPrivateRoomNeedsANameAndAMember() =
        runComposeUiTest {
            showList()

            onNode(newConversation).performClick()
            waitFor(hasText("Private room"))
            tap("Private room")
            waitFor(hasText("New private room") and isHeading())
            onNode(hasSetTextAction()).performTextInput("Surprise")
            tap("Create")
            waitFor(hasText("Pick at least one member."))
            assertEquals(emptyList(), events)

            onNode(hasText("Tomek") and hasRole(Role.Checkbox)).performClick()
            tap("Create")
            assertEquals(listOf("private Surprise $TOMEK"), events)
        }

    @Test
    fun aDirectMessageOpensWithTheMemberPicked() =
        runComposeUiTest {
            showList()

            onNode(newConversation).performClick()
            waitFor(hasText("Direct message"))
            tap("Direct message")
            waitFor(hasText("Direct message") and isHeading())
            // The member's others, by name, never themselves.
            onNode(hasText("Anna") and hasRole(Role.Button)).assertDoesNotExist()
            tap("Ola")
            assertEquals(listOf("direct $OLA"), events)
        }

    @Test
    fun aViewOnlyMemberStartsNothing() =
        runComposeUiTest {
            showList(ChatStates.listState(mayStart = false))

            onNode(newConversation).assertDoesNotExist()
        }
}
