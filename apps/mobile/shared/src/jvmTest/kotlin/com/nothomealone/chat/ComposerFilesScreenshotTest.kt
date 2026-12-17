package com.nothomealone.chat

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.ui.ConversationContent
import com.nothomealone.chat.ui.ConversationScreenActions
import com.nothomealone.chat.ui.ConversationUiState
import com.nothomealone.chat.upload.UploadFailure
import com.nothomealone.chat.upload.UploadState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.mentions.MentionValue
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
 * The composer's files (design 7.4, 7.5, 7.6) in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: [ConversationContent] with a fixed state.
 */
@OptIn(ExperimentalTestApi::class)
class ComposerFilesScreenshotTest {
    private class Scene(
        val uiState: ConversationUiState,
        val draft: ComposerDraft,
        val act: ComposeUiTest.() -> Unit = {},
    )

    private val tomeksAsk = ChatStates.generalMessages.first { it.authorId == ChatStates.TOMEK }

    private val scenes: Map<String, Scene> =
        mapOf(
            "7.4-attach-sheet" to
                Scene(
                    ConversationFixture.uiState(typing = emptyList()).copy(maxFileSize = 100 * MB),
                    ComposerDraft(value = MentionValue("Yes, I'll take her"), replyTo = tomeksAsk),
                ) {
                    onNode(hasContentDescription("Attach files") and hasRole(Role.Button)).performClick()
                    waitFor(hasText("Take a photo or a video"))
                },
            "7.5-upload-queue" to
                Scene(
                    ConversationFixture.uiState(typing = emptyList()).copy(
                        uploads =
                            listOf(
                                upload("u1", "IMG_2041.jpg", UploadState.Uploading(2_090_000)),
                                upload("u2", "VID_2043.mp4", UploadState.Waiting, size = 38 * MB, mediaType = "video/mp4"),
                                upload("u3", "IMG_2040.jpg", UploadState.Uploaded("f3")),
                                upload(
                                    "u4",
                                    "swimming-timetable.pdf",
                                    UploadState.Failed(UploadFailure.Failed),
                                    mediaType = "application/pdf",
                                ),
                            ),
                    ),
                    ComposerDraft(value = MentionValue("Pool photos from Saturday")),
                ),
            "7.6-upload-errors" to
                Scene(
                    ConversationFixture.uiState(typing = emptyList()).copy(
                        uploads =
                            listOf(
                                upload("u1", "IMG_2052.jpg", UploadState.Uploaded("f1"), size = 2_516_582),
                                upload(
                                    "u2",
                                    "holiday-video.mp4",
                                    UploadState.Failed(UploadFailure.TooLarge(100 * MB)),
                                    size = 180 * MB,
                                    mediaType = "video/mp4",
                                ),
                                upload("u3", "IMG_2053.jpg", UploadState.Failed(UploadFailure.StorageNearlyFull)),
                            ),
                    ),
                    ComposerDraft(value = MentionValue("Here's the beach")),
                ),
        )

    private fun upload(
        id: String,
        name: String,
        state: UploadState,
        size: Long = 3_250_586,
        mediaType: String = "image/jpeg",
    ) = FakeUploadQueue.upload(GENERAL, id, name, size = size, mediaType = mediaType, state = state)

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
                                var draft by remember { mutableStateOf(scene.draft) }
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
        const val MB = 1024L * 1024
    }
}
