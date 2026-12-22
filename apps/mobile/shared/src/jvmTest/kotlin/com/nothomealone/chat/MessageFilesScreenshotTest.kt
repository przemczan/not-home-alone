package com.nothomealone.chat

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.ui.ConversationContent
import com.nothomealone.chat.ui.ConversationScreenActions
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
 * A message's files (design 7.2's bubbles, 7.7's viewer) in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: [ConversationContent] with
 * [MessageFilesFixture]'s messages, their pictures drawn by [TestImages].
 */
@OptIn(ExperimentalTestApi::class)
class MessageFilesScreenshotTest {
    private val scenes: Map<String, ComposeUiTest.() -> Unit> =
        mapOf(
            "7.2-attachments" to {},
            "7.7-picture" to { openPicture() },
            "7.7-picture-only" to {
                openPicture()
                onNode(hasContentDescription("IMG_2041.jpg")).performSemanticsAction(SemanticsActions.OnClick)
            },
            "7.7-picture-options" to {
                openPicture()
                onNode(hasContentDescription("More options")).performClick()
                waitFor(hasText("Save the original"))
            },
        )

    private fun ComposeUiTest.openPicture() {
        onNode(hasContentDescription("Open IMG_2041.jpg")).performClick()
        waitFor(hasText("Today at 09:31 · 1 of 3"))
    }

    @BeforeTest
    fun images() = TestImages.install()

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, act) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            NhaTheme(mode) {
                                ConversationContent(
                                    uiState = MessageFilesFixture.uiState(),
                                    draft = ComposerDraft(),
                                    now = ChatStates.NOW,
                                    timeZone = TimeZone.UTC,
                                    snackbar = rememberSnackbarHostState(),
                                    actions = ConversationScreenActions(),
                                )
                            }
                        }
                        waitForIdle()
                        act()
                        // The viewer's opening fade, and the pictures Coil hands over.
                        mainClock.advanceTimeBy(SETTLE_MILLIS)
                        waitForIdle()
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
        const val SETTLE_MILLIS = 1_000L
    }
}
