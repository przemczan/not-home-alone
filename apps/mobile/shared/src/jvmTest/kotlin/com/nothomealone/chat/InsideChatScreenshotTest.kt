package com.nothomealone.chat

import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.chat.data.ConversationFile
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.Pin
import com.nothomealone.chat.ui.ChatAbout
import com.nothomealone.chat.ui.files.ConversationFilesActions
import com.nothomealone.chat.ui.files.ConversationFilesContent
import com.nothomealone.chat.ui.files.ConversationFilesUiState
import com.nothomealone.chat.ui.members.ConversationMembersActions
import com.nothomealone.chat.ui.members.ConversationMembersContent
import com.nothomealone.chat.ui.members.ConversationMembersUiState
import com.nothomealone.chat.ui.pins.ConversationPinsActions
import com.nothomealone.chat.ui.pins.ConversationPinsContent
import com.nothomealone.chat.ui.pins.ConversationPinsUiState
import com.nothomealone.chat.ui.search.ConversationSearchActions
import com.nothomealone.chat.ui.search.ConversationSearchContent
import com.nothomealone.chat.ui.search.ConversationSearchUiState
import com.nothomealone.chat.ui.search.PagedSearchState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.TimeZone
import java.io.IOException
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The screens inside one chat, its search, files, pinned messages and members, in light and dark on a 360 × 780 dp
 * phone, as `screenshots/screens/7.2-chat-<name>-<light|dark>.png`: each screen's content with a fixed state.
 */
@OptIn(ExperimentalTestApi::class)
class InsideChatScreenshotTest {
    private class Scene(
        val fontScale: Float = 1f,
        val act: ComposeUiTest.() -> Unit = {},
        val content: @Composable () -> Unit,
    )

    private fun search(
        query: String,
        messages: List<Message>,
        files: List<ConversationFile>,
    ) = Scene {
        ConversationSearchContent(
            uiState =
                ConversationSearchUiState(
                    InsideChatFixture.general,
                    InsideChatFixture.found(messages, query),
                    InsideChatFixture.found(files, query),
                ),
            input = rememberTextFieldState(query),
            now = ChatStates.NOW,
            actions = ConversationSearchActions(),
            timeZone = TimeZone.UTC,
        )
    }

    private val allFiles =
        ConversationFilesUiState(
            InsideChatFixture.general,
            InsideChatFixture.found(InsideChatFixture.photos),
            InsideChatFixture.found(InsideChatFixture.others),
        )

    private fun files(
        uiState: ConversationFilesUiState = allFiles,
        fontScale: Float = 1f,
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(fontScale, act) {
        ConversationFilesContent(
            uiState = uiState,
            input = rememberTextFieldState(),
            now = ChatStates.NOW,
            actions = ConversationFilesActions(),
            snackbar = rememberSnackbarHostState(),
            timeZone = TimeZone.UTC,
        )
    }

    private fun pins(
        pins: List<Pin> = InsideChatFixture.pins,
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(act = act) {
        ConversationPinsContent(
            uiState = ConversationPinsUiState(InsideChatFixture.general, LoadState.Content(pins, LOADED_AT)),
            now = ChatStates.NOW,
            actions = ConversationPinsActions(),
            snackbar = rememberSnackbarHostState(),
            timeZone = TimeZone.UTC,
        )
    }

    private fun members(
        chat: ChatAbout,
        fontScale: Float = 1f,
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(fontScale, act) {
        ConversationMembersContent(
            uiState = ConversationMembersUiState(chat),
            actions = ConversationMembersActions(links = ConversationFixture.links),
            snackbar = rememberSnackbarHostState(),
            timeZone = TimeZone.UTC,
        )
    }

    private val scenes: Map<String, Scene> =
        mapOf(
            "search" to search("garage", InsideChatFixture.foundMessages, listOf(InsideChatFixture.foundFile)),
            "search-nothing" to search("garrage", emptyList(), emptyList()),
            "files" to files(),
            "files-text-200" to files(fontScale = 2f),
            "files-all-pictures" to
                files {
                    onNode(hasText("All 45")).performClick()
                },
            "files-empty" to
                files(
                    ConversationFilesUiState(
                        InsideChatFixture.birthday,
                        InsideChatFixture.found(emptyList()),
                        InsideChatFixture.found(emptyList()),
                    ),
                ),
            "files-loading" to files(ConversationFilesUiState(InsideChatFixture.general), act = { mainClock.advanceTimeBy(400) }),
            "files-could-not-load" to files(allFiles.copy(photos = PagedSearchState.Failed("", IOException()))),
            "files-offline" to files(allFiles.copy(chat = InsideChatFixture.about(ConversationFixture.general, offline = true))),
            "pins" to pins(),
            "pins-empty" to pins(emptyList()),
            "pin-options" to
                pins {
                    onNode(hasText("The list for the weekend is up")).performTouchInput { click() }
                    waitFor(hasText("Show it in the chat"))
                },
            "members" to members(InsideChatFixture.birthday),
            "members-text-200" to members(InsideChatFixture.birthday, fontScale = 2f),
            "members-general" to members(InsideChatFixture.general),
            "members-busy" to members(InsideChatFixture.busy),
            "members-found" to
                members(InsideChatFixture.birthday) {
                    onNode(hasSetTextAction()).performTextInput("ja")
                    waitFor(hasText("Add to the chat"))
                },
            "members-add" to
                members(InsideChatFixture.parents) {
                    onNode(hasContentDescription("Add members")).performClick()
                    waitFor(hasText("Add to the chat"))
                    onNode(hasText("Jan") and hasRole(Role.Button)).performClick()
                },
        )

    @BeforeTest
    fun images() = TestImages.install()

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/7.2-chat-$key-${mode.name.lowercase()}.png"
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
