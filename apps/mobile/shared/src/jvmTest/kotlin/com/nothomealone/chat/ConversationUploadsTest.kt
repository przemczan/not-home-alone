package com.nothomealone.chat

import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.data.ChatDrafts
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.data.TypingStore
import com.nothomealone.chat.ui.ChatNotice
import com.nothomealone.chat.ui.ConversationViewModel
import com.nothomealone.chat.upload.MAX_FILES_PER_MESSAGE
import com.nothomealone.chat.upload.PickedFile
import com.nothomealone.chat.upload.UploadFailure
import com.nothomealone.chat.upload.UploadState
import com.nothomealone.ui.mentions.MentionValue
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import java.io.IOException
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Instant

/** The composer's files (design 7.4 to 7.6) in [ConversationViewModel]: the tray, Send, and sending once uploaded. */
@OptIn(ExperimentalCoroutinesApi::class)
class ConversationUploadsTest {
    private val repository = FakeChatRepository()
    private val drafts = ChatDrafts()
    private val queue = FakeUploadQueue()
    private val clock =
        object : Clock {
            override fun now(): Instant = ChatStates.NOW
        }

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun TestScope.model(): ConversationViewModel {
        val model = ConversationViewModel(GENERAL, repository, drafts, TypingStore(backgroundScope), queue, FakeFileTransfers(), clock)
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        repository.calls.clear()
        return model
    }

    private fun picked(vararg names: String) = names.map { PickedFile("content://picked/$it") }

    private fun ConversationViewModel.canSend() = draft.value.canSendWith(uploads.value)

    private fun uploaded(id: String) = queue.setState(id, UploadState.Uploaded("file-$id"))

    @Test
    fun pickedFilesGoToTheQueueAndShowInTheTray() =
        runTest {
            val model = model()

            model.onPicked(picked("IMG_2041.jpg", "VID_2043.mp4"))

            assertEquals(listOf("add $GENERAL content://picked/IMG_2041.jpg,content://picked/VID_2043.mp4"), queue.calls)
            assertEquals(
                listOf("IMG_2041.jpg", "VID_2043.mp4"),
                model.uiState.value.uploads
                    .map { it.name },
            )
        }

    @Test
    fun filesPastTenAreLeftOutWithANotice() =
        runTest {
            val model = model()
            model.onPicked(picked(*Array(8) { "a$it.jpg" }))

            model.onPicked(picked("b1.jpg", "b2.jpg", "b3.jpg"))

            assertEquals("add $GENERAL content://picked/b1.jpg,content://picked/b2.jpg", queue.calls.last())
            assertEquals(MAX_FILES_PER_MESSAGE, model.uploads.value.size)
            assertEquals(ChatNotice.TooManyFiles(MAX_FILES_PER_MESSAGE), model.notices.first())

            // A full tray takes none.
            queue.calls.clear()
            model.onPicked(picked("c.jpg"))
            assertEquals(emptyList(), queue.calls)
        }

    @Test
    fun filesThatCantBeCopiedComeBackAsANotice() =
        runTest {
            val model = model()
            queue.addFailure = IOException()

            model.onPicked(picked("gone.pdf"))

            assertEquals(ChatNotice.FilesNotUsable, model.notices.first())
        }

    @Test
    fun sendIsOffUntilEveryFileIsUploadedAndWhileOneFailed() =
        runTest {
            val model = model()
            model.onValueChange(MentionValue("Pool photos from Saturday"))
            assertTrue(model.canSend())

            model.onPicked(picked("IMG_2041.jpg", "swimming-timetable.pdf"))
            assertFalse(model.canSend(), "waiting")
            queue.setState("u1", UploadState.Uploading(1_000))
            uploaded("u2")
            assertFalse(model.canSend(), "uploading")
            queue.setState("u1", UploadState.Failed(UploadFailure.Failed))
            assertFalse(model.canSend(), "failed")
            model.onSend()
            assertFalse(repository.calls.any { it.startsWith("postMessage") })

            uploaded("u1")
            assertTrue(model.canSend())
            model.onValueChange(MentionValue(""))
            assertTrue(model.canSend(), "files go without text")
        }

    @Test
    fun sendIsOffWhilePickedFilesAreStillCopiedIn() =
        runTest {
            val model = model()
            model.onValueChange(MentionValue("Pool photos from Saturday"))
            val copying = CompletableDeferred<Unit>()
            queue.copying = copying

            model.onPicked(picked("VID_2043.mp4"))

            assertTrue(model.uiState.value.filesComing)
            assertFalse(model.draft.value.canSendWith(model.uploads.value, model.uiState.value.filesComing))
            model.onSend()
            assertFalse(repository.calls.any { it.startsWith("postMessage") }, "the text waits for the video")

            copying.complete(Unit)
            assertFalse(model.uiState.value.filesComing)
            uploaded("u1")
            model.onSend()
            assertEquals("postMessage $GENERAL Pool photos from Saturday files=file-u1", repository.calls.last())
        }

    @Test
    fun sendPostsTheFilesInTheTraysOrderAndLetsTheQueueGoOfThem() =
        runTest {
            val model = model()
            model.onPicked(picked("IMG_2041.jpg", "VID_2043.mp4"))
            uploaded("u2")
            uploaded("u1")
            model.onValueChange(MentionValue("Pool photos"))

            model.onSend()

            assertEquals("postMessage $GENERAL Pool photos files=file-u1,file-u2", repository.calls.last())
            assertEquals("sent $GENERAL u1,u2", queue.calls.last())
            assertEquals(emptyList(), model.uploads.value)
            assertTrue(model.draft.value.isEmpty)
        }

    @Test
    fun aFailedPostKeepsTheTray() =
        runTest {
            val model = model()
            model.onPicked(picked("IMG_2041.jpg"))
            uploaded("u1")
            repository.failure = IOException()

            model.onSend()

            assertEquals("postMessage $GENERAL  files=file-u1", repository.calls.last())
            assertEquals(listOf("u1"), model.uploads.value.map { it.id })
            assertFalse(queue.calls.any { it.startsWith("sent") })
            assertIs<ChatNotice.Failed>(model.notices.first())
        }

    @Test
    fun anEditCarriesNoFilesAndLeavesTheTray() =
        runTest {
            val model = model()
            model.onPicked(picked("IMG_2041.jpg"))
            model.onEdit(ChatStates.generalMessages[4]) { "Anna" }
            assertTrue(model.canSend(), "the edit needs only its text")

            model.onSend()

            assertEquals("editMessage $GENERAL g5 Sure, after 16:00", repository.calls.last())
            assertEquals(listOf("u1"), model.uploads.value.map { it.id })
        }

    @Test
    fun retryAndRemoveGoToTheQueue() =
        runTest {
            val model = model()
            model.onRetryUpload("u7")
            model.onRemoveUpload("u8")

            assertEquals(listOf("retry u7", "remove u8"), queue.calls)
        }

    @Test
    fun aDraftThatAsksToSendGoesOnceEveryFileIsUploaded() =
        runTest {
            val model = model()
            // Share-in keeps the draft while the conversation is open.
            drafts.keep(GENERAL, ComposerDraft(MentionValue("From the beach"), sendWhenUploaded = true))
            model.onPicked(picked("IMG_2052.jpg", "IMG_2053.jpg"))
            uploaded("u1")
            assertEquals(emptyList(), repository.calls)

            uploaded("u2")

            assertEquals("postMessage $GENERAL From the beach files=file-u1,file-u2", repository.calls.single())
            assertTrue(model.draft.value.isEmpty)
            assertTrue(drafts.draftOf(GENERAL).isEmpty)
        }

    @Test
    fun aFailedFileLeavesTheSendToTheMember() =
        runTest {
            drafts.keep(GENERAL, ComposerDraft(MentionValue("From the beach"), sendWhenUploaded = true))
            val model = model()
            model.onPicked(picked("IMG_2052.jpg", "IMG_2053.jpg"))
            queue.setState("u1", UploadState.Failed(UploadFailure.StorageNearlyFull))

            assertFalse(model.draft.value.sendWhenUploaded)
            assertEquals("From the beach", model.draft.value.value.text)

            // Retried and uploaded, it waits for the member's Send.
            uploaded("u1")
            uploaded("u2")
            assertEquals(emptyList(), repository.calls)
            model.onSend()
            assertEquals("postMessage $GENERAL From the beach files=file-u1,file-u2", repository.calls.single())
        }
}
