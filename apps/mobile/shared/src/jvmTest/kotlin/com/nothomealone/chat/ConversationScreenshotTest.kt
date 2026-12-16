package com.nothomealone.chat

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.percentOffset
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.ui.ConversationContent
import com.nothomealone.chat.ui.ConversationScreenActions
import com.nothomealone.chat.ui.ConversationUiState
import com.nothomealone.chat.ui.components.MENTION_LIST_TAG
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.TimeZone
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * One conversation (design 7.2, 7.3, 7.9) in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: [ConversationContent] with a fixed state.
 */
@OptIn(ExperimentalTestApi::class)
class ConversationScreenshotTest {
    private class Scene(
        val uiState: ConversationUiState,
        val act: ComposeUiTest.() -> Unit = {},
    )

    private val scenes: Map<String, Scene> =
        mapOf(
            "7.2-conversation" to Scene(ConversationFixture.uiState()),
            "7.3-message-actions" to
                Scene(ConversationFixture.uiState(typing = emptyList())) {
                    onNode(hasText("Sure, after 16:00")).performTouchInput { longClick(percentOffset(0.5f, 0.9f)) }
                    waitFor(hasText("Copy") and hasRole(Role.Button))
                },
            "7.9-mentions" to
                Scene(ConversationFixture.uiState(typing = emptyList())) {
                    onNode(hasSetTextAction()).performTextInput("Who's free? @To")
                    waitFor(hasTestTag(MENTION_LIST_TAG))
                },
        )

    // Ola's drawings in General are photos with the server's copies.
    @BeforeTest
    fun images() = TestImages.install()

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            NhaTheme(mode) {
                                // The composer holds what is typed, as the view model would.
                                var draft by remember { mutableStateOf(ComposerDraft()) }
                                ConversationContent(
                                    uiState = scene.uiState,
                                    draft = draft,
                                    now = ChatStates.NOW,
                                    timeZone = TimeZone.UTC,
                                    snackbar = rememberSnackbarHostState(),
                                    actions = ConversationScreenActions(onValueChange = { draft = draft.copy(value = it) }),
                                )
                            }
                        }
                        waitForIdle()
                        scene.act(this)
                        waitForIdle()
                        // A popup is a root of its own over the screen's: the last root shows both.
                        onAllNodes(isRoot()).onLast().captureRoboImage(path)
                    }
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
