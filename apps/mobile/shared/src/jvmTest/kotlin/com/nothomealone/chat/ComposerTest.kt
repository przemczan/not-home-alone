package com.nothomealone.chat

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.chat.ChatComponentFixture.message
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.ui.components.Composer
import com.nothomealone.chat.upload.Upload
import com.nothomealone.chat.upload.UploadFailure
import com.nothomealone.chat.upload.UploadState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.mentions.MentionValue
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

/** The composer's strips and buttons (design 7.2, 7.4). */
@OptIn(ExperimentalTestApi::class)
class ComposerTest {
    private val events = mutableListOf<String>()
    private val send = hasContentDescription("Send") and hasRole(Role.Button)
    private val attach = hasContentDescription("Attach files") and hasRole(Role.Button)

    private fun ComposeUiTest.showComposer(
        draft: ComposerDraft,
        uploads: List<Upload> = emptyList(),
        maxFileSize: Long? = null,
    ) {
        setContent {
            NhaTheme {
                Composer(
                    draft = draft,
                    conversationName = "General",
                    candidates = ChatComponentFixture.members,
                    nameOf = ChatComponentFixture::nameOf,
                    onValueChange = { events += "value ${it.text}" },
                    onSend = { events += "send" },
                    onCancelReply = { events += "cancel reply" },
                    onCancelEdit = { events += "cancel edit" },
                    uploads = uploads,
                    maxFileSize = maxFileSize,
                    onRetryUpload = { events += "retry $it" },
                    onRemoveUpload = { events += "remove $it" },
                )
            }
        }
        waitForIdle()
    }

    @Test
    fun sendIsOffWhileTheTextIsBlankAndAttachIsOff() =
        runComposeUiTest {
            showComposer(ComposerDraft(value = MentionValue("   ")))

            onNode(send).assertIsNotEnabled()
            onNode(attach).assertIsNotEnabled()
            onNode(hasSetTextAction() and hasContentDescription("Message")).assertExists()
        }

    @Test
    fun sendIsOnWithText() =
        runComposeUiTest {
            showComposer(ComposerDraft(value = MentionValue("Yes, I'll take her")))

            onNode(send).assertIsEnabled().performClick()
            assertEquals(listOf("send"), events)
        }

    @Test
    fun theReplyStripNamesTheAuthorAndItsXCancelsTheReplyOnly() =
        runComposeUiTest {
            val replyTo = message("Can someone take Ola? I'm at work till 18:00.")
            showComposer(ComposerDraft(value = MentionValue("Yes, I'll take her"), replyTo = replyTo))

            onNode(hasText("Replying to Tomek")).assertExists()
            onNode(hasText("Can someone take Ola? I'm at work till 18:00.")).assertExists()
            onNode(hasContentDescription("Cancel reply") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("cancel reply"), events, "the text is left as it is")
            onNode(hasSetTextAction() and hasText("Yes, I'll take her")).assertExists()
        }

    @Test
    fun theEditStripsXCancelsTheEdit() =
        runComposeUiTest {
            val editing = message("Leaving at 16:00.", authorId = ChatComponentFixture.ANNA)
            showComposer(ComposerDraft(value = MentionValue("Leaving at 16:15."), editing = editing))

            onNode(hasText("Edit the message")).assertExists()
            onNode(hasText("Replying to Tomek")).assertDoesNotExist()
            onNode(hasContentDescription("Cancel editing") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("cancel edit"), events)
        }

    private fun upload(
        id: String,
        name: String,
        state: UploadState,
        size: Long = 3_250_586,
    ) = FakeUploadQueue.upload("c1", id, name, size = size, state = state)

    private val mb = 1024L * 1024

    @Test
    fun sendIsOffWhileAFileUploadsAndOnOnceAllAre() =
        runComposeUiTest {
            var uploads by mutableStateOf(listOf(upload("u1", "IMG_2041.jpg", UploadState.Uploading(2_090_000))))
            setContent {
                NhaTheme {
                    Composer(
                        draft = ComposerDraft(value = MentionValue("Pool photos")),
                        conversationName = "General",
                        candidates = ChatComponentFixture.members,
                        nameOf = ChatComponentFixture::nameOf,
                        onValueChange = {},
                        onSend = { events += "send" },
                        onCancelReply = {},
                        onCancelEdit = {},
                        uploads = uploads,
                    )
                }
            }

            onNode(send).assertIsNotEnabled()
            onNode(hasText("0 of 1 uploaded")).assertExists()
            onNode(hasText("64%")).assertExists()
            onNode(hasContentDescription("Cancel upload of IMG_2041.jpg") and hasRole(Role.Button)).assertExists()

            uploads = listOf(upload("u1", "IMG_2041.jpg", UploadState.Uploaded("f1")))
            waitForIdle()
            onNode(hasText("Uploaded, 3.1 MB")).assertExists()
            onNode(send).assertIsEnabled().performClick()
            assertEquals(listOf("send"), events)
        }

    @Test
    fun theTraysRowsSayWhereEachFileStands() =
        runComposeUiTest {
            showComposer(
                ComposerDraft(),
                listOf(
                    upload("u1", "VID_2043.mp4", UploadState.Waiting, size = 38 * mb),
                    upload("u2", "IMG_2044.jpg", UploadState.Paused(3_040_870)),
                    upload("u3", "IMG_2040.jpg", UploadState.Uploaded("f3")),
                ),
            )

            onNode(hasText("1 of 3 uploaded")).assertExists()
            onNode(hasText("Waiting, 38 MB")).assertExists()
            onNode(hasText("Paused, 2.9 MB")).assertExists()
            onNode(hasContentDescription("Remove IMG_2040.jpg") and hasRole(Role.Button)).performClick()
            onNode(send).assertIsNotEnabled()

            onNode(hasContentDescription("Hide files") and hasRole(Role.Button)).performClick()
            waitForIdle()
            onNode(hasText("Waiting, 38 MB")).assertDoesNotExist()
            onNode(hasContentDescription("Show files") and hasRole(Role.Button)).assertExists()
            assertEquals(listOf("remove u3"), events)
        }

    @Test
    fun aFileOverTheLimitNamesItAndOffersOnlyRemove() =
        runComposeUiTest {
            showComposer(
                ComposerDraft(),
                listOf(upload("u1", "holiday-video.mp4", UploadState.Failed(UploadFailure.TooLarge(100 * mb)))),
            )

            onNode(hasText("0 of 1 uploaded, 1 failed")).assertExists()
            onNode(hasText("holiday-video.mp4 is larger than 100 MB")).assertExists()
            onNode(hasText("Retry")).assertDoesNotExist()
            onNode(hasContentDescription("Remove holiday-video.mp4") and hasRole(Role.Button)).performClick()
            onNode(send).assertIsNotEnabled()
            assertEquals(listOf("remove u1"), events)
        }

    @Test
    fun aFileOverALimitNotYetKnownSaysSo() =
        runComposeUiTest {
            showComposer(ComposerDraft(), listOf(upload("u1", "holiday-video.mp4", UploadState.Failed(UploadFailure.TooLarge(null)))))

            onNode(hasText("holiday-video.mp4 is larger than the server takes")).assertExists()
            onNode(hasText("Retry")).assertDoesNotExist()
        }

    @Test
    fun aFileOverALimitTheServerSaidBeforeNamesIt() =
        runComposeUiTest {
            showComposer(
                ComposerDraft(),
                listOf(upload("u1", "holiday-video.mp4", UploadState.Failed(UploadFailure.TooLarge(null)))),
                maxFileSize = 100 * mb,
            )

            onNode(hasText("holiday-video.mp4 is larger than 100 MB")).assertExists()
        }

    @Test
    fun aFullServerAndOtherFailuresOfferRetry() =
        runComposeUiTest {
            showComposer(
                ComposerDraft(value = MentionValue("Here's the beach")),
                listOf(
                    upload("u1", "IMG_2053.jpg", UploadState.Failed(UploadFailure.StorageNearlyFull)),
                    upload("u2", "swimming-timetable.pdf", UploadState.Failed(UploadFailure.Failed)),
                ),
            )

            onNode(hasText("The server's storage is nearly full. Ask an admin to free some space.")).assertExists()
            onNode(hasText("Upload failed")).assertExists()
            onNode(send).assertIsNotEnabled()
            onNode(hasContentDescription("Retry upload of IMG_2053.jpg") and hasRole(Role.Button)).performClick()
            onNode(hasContentDescription("Retry upload of swimming-timetable.pdf") and hasRole(Role.Button)).performClick()
            onNode(hasContentDescription("Remove swimming-timetable.pdf") and hasRole(Role.Button)).performClick()
            assertEquals(listOf("retry u1", "retry u2", "remove u2"), events)
        }

    @Test
    fun anEditShowsNoTrayAndSendsWithItsText() =
        runComposeUiTest {
            val editing = message("Leaving at 16:00.", authorId = ChatComponentFixture.ANNA)
            showComposer(
                ComposerDraft(value = MentionValue("Leaving at 16:15."), editing = editing),
                listOf(upload("u1", "IMG_2041.jpg", UploadState.Waiting)),
            )

            onNode(hasText("IMG_2041.jpg")).assertDoesNotExist()
            onNode(send).assertIsEnabled()
        }
}
