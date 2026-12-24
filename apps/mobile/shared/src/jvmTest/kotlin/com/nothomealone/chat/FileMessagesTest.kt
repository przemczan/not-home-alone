package com.nothomealone.chat

import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.upload.FileMessages
import com.nothomealone.chat.upload.FilesBeingSent
import com.nothomealone.chat.upload.MAX_FILES_PER_MESSAGE
import com.nothomealone.files.upload.FakeUploadQueue
import com.nothomealone.files.upload.PickedFile
import com.nothomealone.files.upload.UploadFailure
import com.nothomealone.files.upload.UploadState
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Files that send themselves, as one message once every one of them is uploaded. */
@OptIn(ExperimentalCoroutinesApi::class)
class FileMessagesTest {
    private val repository = FakeChatRepository()
    private val queue = FakeUploadQueue()

    private fun TestScope.fileMessages() =
        FileMessages(repository, queue, CoroutineScope(backgroundScope.coroutineContext + UnconfinedTestDispatcher(testScheduler)))

    private fun picked(vararg names: String) = names.map { PickedFile("content://picked/$it") }

    private fun uploaded(id: String) = queue.setState(id, UploadState.Uploaded("file-$id"))

    @Test
    fun oneMessageGoesInThePickedOrderOnceEveryFileIsUploaded() =
        runTest {
            val files = fileMessages()
            files.send(GENERAL, picked("IMG_2041.jpg", "VID_2043.mp4"), text = "From the pool", replyToId = "g1")
            uploaded("u2")
            assertEquals(emptyList(), repository.calls)

            uploaded("u1")

            assertEquals("postMessage $GENERAL From the pool reply=g1 files=file-u1,file-u2", repository.calls.single())
            assertEquals("sent $GENERAL u1,u2", queue.calls.last())
            assertEquals(FilesBeingSent(), files.beingSent(GENERAL).first())
        }

    @Test
    fun aFailedFileHoldsTheMessageUntilItIsStopped() =
        runTest {
            val files = fileMessages()
            files.send(GENERAL, picked("IMG_2041.jpg", "VID_2043.mp4"))
            queue.setState("u2", UploadState.Failed(UploadFailure.Failed))
            uploaded("u1")
            assertEquals(emptyList(), repository.calls)

            queue.remove("u2")

            assertEquals("postMessage $GENERAL  files=file-u1", repository.calls.single())
        }

    @Test
    fun aFailedPostKeepsTheFilesAndItsTextUntilTriedAgain() =
        runTest {
            val files = fileMessages()
            repository.failure = IOException()
            files.send(GENERAL, picked("IMG_2041.jpg"), text = "From the pool")
            uploaded("u1")

            val held = files.beingSent(GENERAL).first()
            assertTrue(held.postFailed)
            assertEquals(listOf("u1"), held.uploads.map { it.id })
            assertEquals(1, repository.calls.size)

            repository.failure = null
            files.tryAgain(GENERAL)

            assertEquals("postMessage $GENERAL From the pool files=file-u1", repository.calls.last())
            assertEquals(2, repository.calls.size)
        }

    @Test
    fun filesPastTenAreLeftOutCountingThoseStillWaiting() =
        runTest {
            val files = fileMessages()
            assertEquals(0, files.send(GENERAL, picked(*Array(MAX_FILES_PER_MESSAGE - 2) { "a$it.jpg" })))

            assertEquals(1, files.send(GENERAL, picked("b1.jpg", "b2.jpg", "b3.jpg")))

            assertEquals("add $GENERAL content://picked/b1.jpg,content://picked/b2.jpg", queue.calls.last())
        }

    @Test
    fun moreFilesThanAMessageTakesGoInTwo() =
        runTest {
            queue.add(GENERAL, picked(*Array(MAX_FILES_PER_MESSAGE + 1) { "a$it.jpg" }))
            fileMessages().watch(GENERAL)

            val ids = (1..MAX_FILES_PER_MESSAGE + 1).map { "u$it" }.onEach(::uploaded)

            val first = ids.take(MAX_FILES_PER_MESSAGE).joinToString(",") { "file-$it" }
            assertEquals(listOf("postMessage $GENERAL  files=$first", "postMessage $GENERAL  files=file-${ids.last()}"), repository.calls)
        }

    @Test
    fun theTextOfFilesThatWereAllStoppedDoesNotJoinLaterOnes() =
        runTest {
            val files = fileMessages()
            files.send(GENERAL, picked("IMG_2041.jpg"), text = "From the pool", replyToId = "g1")
            queue.remove("u1")

            files.send(GENERAL, picked("IMG_2050.jpg"))
            uploaded("u2")

            assertEquals("postMessage $GENERAL  files=file-u2", repository.calls.single())
        }

    @Test
    fun filesStillCopiedInAreWaitedFor() =
        runTest {
            val files = fileMessages()
            files.send(GENERAL, picked("IMG_2041.jpg"))
            val copying = CompletableDeferred<Unit>()
            queue.copying = copying
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { files.send(GENERAL, picked("VID_2043.mp4")) }
            uploaded("u1")
            assertTrue(files.beingSent(GENERAL).first().coming)
            assertEquals(emptyList(), repository.calls)

            copying.complete(Unit)
            uploaded("u2")

            assertEquals("postMessage $GENERAL  files=file-u1,file-u2", repository.calls.single())
        }
}
