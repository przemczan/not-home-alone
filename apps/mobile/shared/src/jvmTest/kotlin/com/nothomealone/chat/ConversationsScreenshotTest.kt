package com.nothomealone.chat

import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.chat.ChatStates.ANNA
import com.nothomealone.chat.ChatStates.JAN
import com.nothomealone.chat.ChatStates.OLA
import com.nothomealone.chat.ChatStates.TOMEK
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationKind
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.ui.ConversationsActions
import com.nothomealone.chat.ui.ConversationsContent
import com.nothomealone.chat.ui.ConversationsUiState
import com.nothomealone.chat.ui.search.MessageSearchActions
import com.nothomealone.chat.ui.search.MessageSearchContent
import com.nothomealone.chat.ui.search.MessageSearchUiState
import com.nothomealone.chat.ui.search.NextPage
import com.nothomealone.chat.ui.search.PagedSearchState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_layout_grid
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.shell.LocalMainTabs
import com.nothomealone.shell.MainTabs
import com.nothomealone.ui.components.DockTab
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.TimeZone
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The chats and the search of their messages in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/7.1-<name>-<light|dark>.png`: [ConversationsContent] with a fixed state, over the shell's tabs.
 */
@OptIn(ExperimentalTestApi::class)
class ConversationsScreenshotTest {
    private class Scene(
        val fontScale: Float = 1f,
        val content: @Composable () -> Unit,
        val act: ComposeUiTest.() -> Unit = {},
    )

    private fun tabs(unread: Int) =
        MainTabs(
            tabs =
                listOf(
                    DockTab("Today", Res.drawable.ic_house, selected = false) {},
                    DockTab("Shopping", Res.drawable.ic_shopping_cart, selected = false) {},
                    DockTab("Calendar", Res.drawable.ic_calendar, selected = false) {},
                    DockTab("Chat", Res.drawable.ic_message_circle, selected = true, count = unread) {},
                    DockTab("More", Res.drawable.ic_layout_grid, selected = false) {},
                ),
            more = null,
        )

    private fun chats(
        uiState: ConversationsUiState = ChatStates.listState(),
        fontScale: Float = 1f,
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(
        fontScale = fontScale,
        content = {
            val unread = uiState.loaded.orEmpty().sumOf { it.unreadCount }
            CompositionLocalProvider(LocalMainTabs provides tabs(unread)) {
                ConversationsContent(
                    uiState = uiState,
                    now = ChatStates.NOW,
                    timeZone = TimeZone.UTC,
                    actions = ConversationsActions(links = ConversationFixture.links),
                    snackbar = rememberSnackbarHostState(),
                )
            }
        },
        act = act,
    )

    private fun search(
        query: String,
        state: PagedSearchState<Message>,
    ) = Scene(
        content = {
            MessageSearchContent(
                uiState = MessageSearchUiState(state, ChatStates.conversations, ChatStates.members, ANNA),
                input = rememberTextFieldState(query),
                now = ChatStates.NOW,
                timeZone = TimeZone.UTC,
                actions = MessageSearchActions(),
            )
        },
    )

    private fun ComposeUiTest.open(
        button: String,
        shown: String,
    ) {
        onNode(hasContentDescription(button) and hasRole(Role.Button)).performClick()
        waitFor(hasText(shown))
    }

    private fun room(
        id: String,
        name: String,
        author: String,
        text: String,
        at: String,
        unread: Int = 0,
        kind: ConversationKind = ConversationKind.FamilyRoom,
    ): Conversation = ChatStates.conversation(id, kind, name = name, last = ChatStates.last(author, text, at), unread = unread)

    private val busy =
        listOf(
            ChatStates.general(
                last = ChatStates.last(TOMEK, "I'm bringing the folding chairs and two tables", "2026-12-16T09:15:00Z"),
                unread = 128,
            ),
            room(
                "b1",
                "Summer house by the lake, July 2027",
                OLA,
                "The owner confirmed both weeks, we only have to pay the deposit",
                "2026-12-16T09:02:00Z",
                unread = 48,
            ),
            room("b2", "Grandma's 80th", JAN, "I found the old photos", "2026-12-16T08:50:00Z", unread = 17),
            ChatStates.directMessage("b3", TOMEK, ChatStates.last(TOMEK, "Call me when you can", "2026-12-16T08:31:00Z"), unread = 2),
        ) +
            List(20) {
                room(
                    "r$it",
                    "Football parents ${it + 1}",
                    TOMEK,
                    "Training is moved to six",
                    "2026-12-14T18:${59 - it}:00Z",
                    unread =
                        it % 3,
                )
            }

    private val found =
        listOf(
            ChatStates.message(
                "s1",
                TOMEK,
                "The old bike is hidden behind the boxes in the garage",
                "2026-12-14T18:00:00Z",
                ChatStates.PARENTS,
            ),
            ChatStates.message("s2", ANNA, "The garage key is on the hook", "2026-12-13T09:00:00Z", ChatStates.DM_TOMEK),
            ChatStates.message("s3", JAN, "Is the garage open?", "2026-10-02T15:00:00Z", ChatStates.DM_JAN),
            ChatStates.message("s4", OLA, "Garage sale on Saturday!", "2025-09-02T15:00:00Z"),
        )

    private val scenes: Map<String, Scene> =
        mapOf(
            "chats" to chats(),
            "chats-text-200" to chats(fontScale = 2f),
            "chats-busy" to chats(ChatStates.listState(conversations = busy)),
            "chats-unread" to
                chats {
                    open("More options", "Chat notifications")
                    onNode(hasText("Unread") and hasRole(Role.Button)).performClick()
                    waitFor(hasContentDescription("Remove the filter Unread only"))
                },
            "chats-options" to chats { open("More options", "Chat notifications") },
            "chat-options" to
                chats {
                    onNode(hasText("Parents") and hasRole(Role.Button)).performTouchInput { longClick() }
                    waitFor(hasText("Parents") and isHeading())
                },
            "chats-found" to
                chats {
                    onNode(hasSetTextAction()).performTextInput("jan")
                    waitFor(hasText("Make a room called “jan”"))
                },
            "new-chat" to chats { open("New chat", "Make a room") },
            "new-room" to
                chats {
                    open("New chat", "Make a room")
                    onNode(hasText("Make a room")).performClick()
                    waitFor(hasText("Who sees it"))
                    onNode(hasSetTextAction()).performTextInput("Ski trip")
                    listOf("Tomek", "Jan").forEach { onNode(hasText(it) and hasRole(Role.Button)).performClick() }
                },
            "chats-loading" to chats(ConversationsUiState(mayStart = true)),
            "chats-empty" to chats(ChatStates.listState(conversations = emptyList())),
            "chats-offline" to chats(ChatStates.listState().copy(offline = true)),
            "chats-could-not-load" to chats(ConversationsUiState(conversations = LoadState.Error(IOException("No route")))),
            "search" to search("garage", PagedSearchState.Found("garage", found, total = 4, nextPage = NextPage.None)),
            "search-more-failed" to
                search("garage", PagedSearchState.Found("garage", found, total = 54, nextPage = NextPage.Failed("4"))),
            "search-nothing" to search("garrage", PagedSearchState.Found("garrage", emptyList(), total = 0, nextPage = NextPage.None)),
            "search-could-not-load" to search("garage", PagedSearchState.Failed("garage")),
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/7.1-$key-${mode.name.lowercase()}.png"
                try {
                    capture(scene, mode, path)
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private fun capture(
        scene: Scene,
        mode: ThemeMode,
        path: String,
    ) = runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
        setContent { NhaTheme(mode) { WithFontScale(scene.fontScale) { scene.content() } } }
        waitForIdle()
        scene.act(this)
        waitForIdle()
        onRoot().captureRoboImage(path)
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
