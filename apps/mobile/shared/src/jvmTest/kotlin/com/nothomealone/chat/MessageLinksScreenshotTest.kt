package com.nothomealone.chat

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.ui.ConversationContent
import com.nothomealone.chat.ui.ConversationScreenActions
import com.nothomealone.links.LocalLinkedModules
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Links in messages (design 7.2's bubbles, with no design of their own: the web's ItemLink in the mobile
 * tokens) in light and dark, on a 360 × 780 dp phone, as `screenshots/screens/<design number>-<name>-<light|dark>.png`:
 * [ConversationContent] with [MessageLinksFixture]'s messages.
 */
@OptIn(ExperimentalTestApi::class)
class MessageLinksScreenshotTest {
    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
            val path = "screenshots/screens/7.2-links-${mode.name.lowercase()}.png"
            try {
                runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                    setContent {
                        NhaTheme(mode) {
                            CompositionLocalProvider(LocalLinkedModules provides MessageLinksFixture.linkedModules) {
                                ConversationContent(
                                    uiState = MessageLinksFixture.uiState(),
                                    draft = ComposerDraft(),
                                    now = ChatStates.NOW,
                                    timeZone = TimeZone.UTC,
                                    snackbar = rememberSnackbarHostState(),
                                    actions = ConversationScreenActions(),
                                )
                            }
                        }
                    }
                    waitForIdle()
                    onRoot().captureRoboImage(path)
                }
            } catch (error: AssertionError) {
                failures += "$path: ${error.message}"
            } catch (error: Exception) {
                fail("$path couldn't be rendered", error)
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
