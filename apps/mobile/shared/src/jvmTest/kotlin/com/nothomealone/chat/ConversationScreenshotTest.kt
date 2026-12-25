package com.nothomealone.chat

import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.percentOffset
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.ui.event.CalendarNewEvent
import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.ui.ConversationContent
import com.nothomealone.chat.ui.ConversationScreenActions
import com.nothomealone.chat.ui.ConversationUiState
import com.nothomealone.chat.ui.poll.PollEvent
import com.nothomealone.chat.ui.poll.PollForm
import com.nothomealone.chat.upload.FilesBeingSent
import com.nothomealone.data.cache.LoadState
import com.nothomealone.files.upload.FakeUploadQueue
import com.nothomealone.files.upload.UploadFailure
import com.nothomealone.files.upload.UploadState
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.mentions.MENTION_LIST_TAG
import com.nothomealone.ui.mentions.MentionValue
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
import kotlin.time.Duration.Companion.minutes

/**
 * One conversation in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: [ConversationContent] with a fixed state.
 */
@OptIn(ExperimentalTestApi::class)
class ConversationScreenshotTest {
    private class Scene(
        val uiState: ConversationUiState,
        val fontScale: Float = 1f,
        val draft: ComposerDraft = ComposerDraft(),
        /** A new poll being written, made anew for each picture. */
        val pollForm: () -> PollForm? = { null },
        val act: ComposeUiTest.() -> Unit = {},
    )

    private val quiet = ConversationFixture.uiState(typing = emptyList())

    /** The spinner comes late. */
    private val lateSpinner: ComposeUiTest.() -> Unit = { mainClock.advanceTimeBy(400) }

    private val messageOptions: ComposeUiTest.() -> Unit = {
        onNode(hasText("Sure, after 16:00")).performTouchInput { click(percentOffset(0.5f, 0.9f)) }
        waitFor(hasText("Copy") and hasRole(Role.Button))
    }

    private fun writtenPoll() =
        PollForm().apply {
            question.setTextAndPlaceCursorAtEnd("What shall we do on Sunday?")
            listOf("Ice skating", "Swimming", "Board games").forEach(::addText)
        }

    private fun tapping(
        label: String,
        shown: String,
    ): ComposeUiTest.() -> Unit =
        {
            onNode(hasContentDescription(label) and hasRole(Role.Button)).performClick()
            waitFor(hasText(shown))
        }

    private val parents = ChatStates.conversations.first { it.id == ChatStates.PARENTS }

    /** A busy day of Tomek's and Jan's, all of it unread from the first. */
    private val busy =
        quiet.copy(
            messages =
                LoadState.Content(
                    ConversationMessages(
                        List(128) {
                            ChatStates.message(
                                id = "b$it",
                                authorId = if (it / 3 % 2 == 0) ChatStates.TOMEK else ChatStates.JAN,
                                text = "Message ${it + 1}",
                                at = (ChatStates.NOW - (128 - it).minutes).toString(),
                            )
                        },
                        hasOlder = true,
                    ),
                    LOADED_AT,
                ),
            newMessagesFrom = "b0",
            newMessagesCount = 128,
        )

    private val sending =
        quiet.copy(
            beingSent =
                FilesBeingSent(
                    listOf(
                        FakeUploadQueue.upload(GENERAL, "u1", "IMG_2041.jpg", state = UploadState.Uploaded("f1")),
                        FakeUploadQueue.upload(
                            GENERAL,
                            "u2",
                            "VID_2043.mp4",
                            mediaType = "video/mp4",
                            state = UploadState.Uploading(1_250_000),
                        ),
                        FakeUploadQueue.upload(
                            GENERAL,
                            "u3",
                            "swimming-timetable.pdf",
                            mediaType = "application/pdf",
                            state = UploadState.Failed(UploadFailure.Failed),
                        ),
                    ),
                ),
        )

    private val scenes: Map<String, Scene> =
        mapOf(
            "7.2-conversation" to Scene(ConversationFixture.uiState()),
            "7.2-conversation-text-200" to Scene(ConversationFixture.uiState(), fontScale = 2f),
            "7.2-conversation-busy" to Scene(busy),
            "7.2-conversation-empty" to
                Scene(quiet.copy(messages = LoadState.Content(ConversationMessages(emptyList(), hasOlder = false), LOADED_AT))),
            "7.2-conversation-loading" to Scene(ConversationUiState(), act = lateSpinner),
            "7.2-conversation-could-not-load" to Scene(quiet.copy(messages = LoadState.Error(IOException("No route")))),
            "7.2-conversation-offline" to Scene(quiet.copy(offline = true)),
            "7.2-conversation-options" to
                Scene(quiet.copy(conversation = LoadState.Content(parents, LOADED_AT)), act = tapping("More options", "Add members")),
            "7.2-conversation-options-general" to Scene(quiet, act = tapping("More options", "Members")),
            "7.2-conversation-reply" to
                Scene(quiet, draft = ComposerDraft(MentionValue("Yes, of course"), replyTo = ChatStates.generalMessages.last())),
            "7.3-message-actions" to Scene(quiet, act = messageOptions),
            "7.3-message-actions-text-200" to Scene(quiet, fontScale = 2f, act = messageOptions),
            "7.4-attach" to Scene(quiet, act = tapping("Send a file or a poll", "Camera")),
            "7.4-poll-form" to Scene(quiet, pollForm = ::writtenPoll),
            "7.4-poll-form-text-200" to Scene(quiet, fontScale = 2f, pollForm = ::writtenPoll),
            "7.4-poll-open" to Scene(PollStates.uiState(PollStates.open)),
            "7.4-poll-closed" to Scene(PollStates.uiState(PollStates.closed)),
            "7.5-being-sent" to Scene(sending),
            "7.9-mentions" to
                Scene(quiet) {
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
                                WithFontScale(scene.fontScale) {
                                    // The field holds what is typed, as the view model would.
                                    var draft by remember { mutableStateOf(scene.draft) }
                                    ConversationContent(
                                        uiState = scene.uiState,
                                        draft = draft,
                                        now = ChatStates.NOW,
                                        timeZone = TimeZone.UTC,
                                        snackbar = rememberSnackbarHostState(),
                                        pollForm = remember { scene.pollForm() },
                                        pollEvent = PollEvent(offered = CalendarNewEvent),
                                        actions =
                                            ConversationScreenActions(
                                                onValueChange = { draft = draft.copy(value = it) },
                                                links = ConversationFixture.links,
                                            ),
                                    )
                                }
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
