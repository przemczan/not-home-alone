package com.nothomealone.chat

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.chat.ui.share.ChatAccess
import com.nothomealone.chat.ui.share.ChatsToSendTo
import com.nothomealone.chat.ui.share.SendToActions
import com.nothomealone.chat.ui.share.SendToContent
import com.nothomealone.chat.ui.share.SendToUiState
import com.nothomealone.chat.ui.share.SharedFile
import com.nothomealone.chat.ui.share.SharedItems
import com.nothomealone.data.cache.LoadState
import com.nothomealone.files.upload.FileDescription
import com.nothomealone.files.upload.PickedFile
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * What another app shares, on its way to a chat, in light and dark on a 360 × 780 dp phone, as
 * `screenshots/screens/7.8-share-in-<name>-<light|dark>.png`: [SendToContent] with General used last.
 */
@OptIn(ExperimentalTestApi::class)
class SendToScreenshotTest {
    private class Scene(
        val uiState: SendToUiState,
        val fontScale: Float = 1f,
    )

    private fun shared(
        files: List<SharedFile>,
        text: String? = null,
    ) = SendToUiState(
        items = SharedItems(files, text),
        access = ChatAccess.Allowed,
        chats =
            ChatsToSendTo(
                conversations =
                    LoadState.Content(
                        ChatStates.listOrder.map { id ->
                            ChatStates.conversations.first { it.id == id }
                        },
                        LOADED_AT,
                    ),
                members = ChatStates.members,
                viewerId = ChatStates.ANNA,
            ),
    )

    // The pictures' URIs are ones TestImages draws a picture for.
    private fun photos(count: Int) =
        List(count) {
            SharedFile(PickedFile("${ChatStates.FILES}/shared-$it"), FileDescription("IMG_207$it.jpg", "image/jpeg", size = 2_150_000))
        }

    private val documents =
        List(7) { SharedFile(PickedFile("content://bills/$it"), FileDescription("Bill $it.pdf", "application/pdf", size = 5_690_000)) }

    private val scenes =
        mapOf(
            "photos" to Scene(shared(photos(2))),
            "photos-text-200" to Scene(shared(photos(2)), fontScale = 2f),
            "many-photos" to Scene(shared(photos(7))),
            "files" to Scene(shared(photos(1) + documents)),
            "text" to Scene(shared(emptyList(), text = "https://family.example/recipe")),
            "nowhere" to Scene(shared(photos(2)).copy(access = ChatAccess.Unavailable)),
        )

    @BeforeTest
    fun images() = TestImages.install()

    @Test
    fun everySceneLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/7.8-share-in-$key-${mode.name.lowercase()}.png"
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
    ) = runDesktopComposeUiTest(width = 360, height = 780) {
        setContent {
            NhaTheme(mode) {
                WithFontScale(scene.fontScale) {
                    SendToContent(uiState = scene.uiState, actions = SendToActions(), snackbar = rememberSnackbarHostState())
                }
            }
        }
        waitForIdle()
        onRoot().captureRoboImage(path)
    }
}
