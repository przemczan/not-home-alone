package com.nothomealone.chat

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.chat.ui.share.ChatAccess
import com.nothomealone.chat.ui.share.SendToActions
import com.nothomealone.chat.ui.share.SendToContent
import com.nothomealone.chat.ui.share.SendToUiState
import com.nothomealone.chat.ui.share.SharedFile
import com.nothomealone.chat.ui.share.SharedItems
import com.nothomealone.chat.upload.FileDescription
import com.nothomealone.chat.upload.PickedFile
import com.nothomealone.data.cache.LoadState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Send to (design 7.8) in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/7.8-send-to-<light|dark>.png`: [SendToContent] with one photo coming and General chosen.
 */
@OptIn(ExperimentalTestApi::class)
class SendToScreenshotTest {
    // The photo's URI is one TestImages draws a picture for.
    private val uiState =
        SendToUiState(
            items =
                SharedItems(
                    files =
                        listOf(
                            SharedFile(
                                PickedFile("${ChatStates.FILES}/shared-2077"),
                                FileDescription(name = "IMG_2077.jpg", mediaType = "image/jpeg", size = 2_516_582),
                            ),
                        ),
                    text = null,
                ),
            access = ChatAccess.Allowed,
            conversations = LoadState.Content(ChatStates.conversations, LOADED_AT),
            members = ChatStates.members,
            viewerId = ChatStates.ANNA,
            selected = ChatStates.GENERAL,
        )

    @BeforeTest
    fun images() = TestImages.install()

    @Test
    fun sendToLooksAsRecorded() {
        val failures = mutableListOf<String>()
        listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
            val path = "screenshots/screens/7.8-send-to-${mode.name.lowercase()}.png"
            try {
                runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                    setContent {
                        NhaTheme(mode) {
                            SendToContent(uiState = uiState, actions = SendToActions(), snackbar = rememberSnackbarHostState())
                        }
                    }
                    waitForIdle()
                    onAllNodes(isRoot()).onLast().captureRoboImage(path)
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
