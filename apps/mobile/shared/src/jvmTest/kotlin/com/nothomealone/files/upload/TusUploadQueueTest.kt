package com.nothomealone.files.upload

import androidx.room3.Room
import com.nothomealone.auth.Family
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.local.AppDatabase
import com.nothomealone.data.local.AppDatabaseConstructor
import com.nothomealone.data.local.buildAppDatabase
import com.nothomealone.data.upload.TusClient
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.shoppinglist.TestClock
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.job
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import java.io.File
import java.io.IOException
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.days
import kotlin.time.Instant

class TusUploadQueueTest {
    private val directory = Files.createTempDirectory("upload-queue-test").toFile()
    private val cache = directory.resolve("cache")
    private val database: AppDatabase =
        buildAppDatabase(Room.inMemoryDatabaseBuilder<AppDatabase> { AppDatabaseConstructor.initialize() })
    private val dao = database.uploadResumeDao()
    private val server = FakeTusServer()
    private val network = JvmNetworkMonitor()
    private val clock = TestClock(Instant.parse("2026-12-16T10:00:00Z"))
    private val store = JvmUploadFileStore(cache)
    private val session =
        MutableStateFlow<SessionState>(
            SessionState.SignedIn(
                checkNotNull(ServerAddress.fromSaved("home.example")),
                SignedInMember("m1", "Anna Nowak", isAdmin = false),
                Family(null),
            ),
        )

    @AfterTest
    fun cleanUp() {
        database.close()
        directory.deleteRecursively()
    }

    private fun queue(scope: CoroutineScope) =
        TusUploadQueue(
            tusClient = TusClient(server.client, serverOrigin = { "https://home.example" }, chunkSize = CHUNK),
            fileStore = store,
            dao = dao,
            networkMonitor = network,
            session = session,
            scope = scope,
            clock = clock,
        )

    /** A queue running as the app runs it, in the test's background. */
    private fun TestScope.runningQueue(scope: CoroutineScope = backgroundScope): TusUploadQueue =
        queue(scope).also { queue -> scope.launch { queue.run() } }

    /** A picked file of [content], in a folder of its own. */
    private fun picked(
        name: String,
        content: String = "hello world!",
    ): PickedFile {
        val file = directory.resolve("picked").resolve(name)
        file.parentFile.mkdirs()
        file.writeText(content)
        return PickedFile(file.absolutePath)
    }

    private suspend fun TusUploadQueue.awaitTray(
        tray: String = "c1",
        until: (List<Upload>) -> Boolean,
    ): List<Upload> = uploads(tray).first(until)

    private suspend fun TusUploadQueue.awaitState(until: (UploadState) -> Boolean): Upload =
        awaitTray { it.isNotEmpty() && until(it.single().state) }.single()

    private fun cachedFiles(): List<File> = cache.listFiles().orEmpty().toList()

    @Test
    fun createsTheUploadAndSendsItInChunksUntilItIsUploaded() =
        runTest {
            val queue = runningQueue()

            queue.add("c1", listOf(picked("photo.jpg")))
            val upload = queue.awaitState { it is UploadState.Uploaded }

            assertEquals(UploadState.Uploaded("file-photo.jpg"), upload.state)
            assertEquals("photo.jpg", upload.name)
            assertEquals("image/jpeg", upload.mediaType)
            assertEquals(12, upload.size)
            assertTrue(File(upload.cachedPath).isFile)
            assertEquals(
                listOf(
                    "POST /api/v1/uploads",
                    "PATCH /api/v1/uploads/u1 @0",
                    "PATCH /api/v1/uploads/u1 @4",
                    "PATCH /api/v1/uploads/u1 @8",
                ),
                server.requests,
            )
            assertEquals(
                "hello world!",
                server.uploads
                    .getValue("/api/v1/uploads/u1")
                    .bytes
                    .toString(Charsets.UTF_8),
            )
            val row = dao.upload(upload.id)!!
            assertEquals("file-photo.jpg", row.fileId)
            assertEquals("https://home.example/api/v1/uploads/u1", row.location)
            assertEquals(Instant.parse("2026-12-23T10:00:00Z").toEpochMilliseconds(), row.expiresAt)
            assertEquals(12, row.uploadOffset)
        }

    @Test
    fun asksTheServersOffsetWhenItTookAChunkOnlyInPart() =
        runTest {
            server.takes = { _, offset, size -> if (offset == 4L) 2 else size }
            val queue = runningQueue()

            queue.add("c1", listOf(picked("notes.txt")))
            queue.awaitState { it is UploadState.Uploaded }

            assertEquals(
                listOf(
                    "POST /api/v1/uploads",
                    "PATCH /api/v1/uploads/u1 @0",
                    "PATCH /api/v1/uploads/u1 @4",
                    "HEAD /api/v1/uploads/u1",
                    "PATCH /api/v1/uploads/u1 @6",
                    "PATCH /api/v1/uploads/u1 @10",
                ),
                server.requests,
            )
            assertEquals(
                "hello world!",
                server.uploads
                    .getValue("/api/v1/uploads/u1")
                    .bytes
                    .toString(Charsets.UTF_8),
            )
        }

    @Test
    fun aRestartedAppResumesFromTheServersOffset() =
        runTest {
            val killed = CompletableDeferred<Unit>()
            server.onPatch = { _, offset ->
                if (offset == 8L && !killed.isCompleted) {
                    killed.complete(Unit)
                    awaitCancellation()
                }
                null
            }
            val appScope = CoroutineScope(backgroundScope.coroutineContext + Job(backgroundScope.coroutineContext.job))
            val first = runningQueue(appScope)
            first.add("c1", listOf(picked("video.mp4")))
            killed.await()
            // Android kills the app with the third chunk on its way.
            appScope.cancel()
            appScope.coroutineContext.job.join()
            server.requests.clear()

            val second = runningQueue()
            val upload = second.awaitState { it is UploadState.Uploaded }

            assertEquals(UploadState.Uploaded("file-video.mp4"), upload.state)
            assertEquals(listOf("HEAD /api/v1/uploads/u1", "PATCH /api/v1/uploads/u1 @8"), server.requests)
            assertEquals(
                "hello world!",
                server.uploads
                    .getValue("/api/v1/uploads/u1")
                    .bytes
                    .toString(Charsets.UTF_8),
            )
        }

    @Test
    fun resumeDropsAnExpiredUploadAndItsCopy() =
        runTest {
            val copy = store.copyIn(picked("old.jpg"))
            dao.insert(listOf(row("expired", copy, location = "https://home.example/api/v1/uploads/old", expiresAt = clock.now() - 1.days)))
            val queue = queue(backgroundScope)

            queue.resume()

            assertEquals(emptyList(), queue.uploads("c1").first())
            assertNull(dao.upload("expired"))
            assertFalse(File(copy.path).exists())
            assertEquals(emptyList(), server.requests)
        }

    @Test
    fun anUploadTheServerForgotStartsAgainFromTheCachedCopy() =
        runTest {
            val copy = store.copyIn(picked("forgotten.jpg"))
            dao.insert(
                listOf(row("forgotten", copy, location = "https://home.example/api/v1/uploads/old", expiresAt = clock.now() + 1.days)),
            )
            val queue = runningQueue()

            val upload = queue.awaitState { it is UploadState.Uploaded }

            assertEquals("forgotten", upload.id)
            assertEquals(
                listOf(
                    "HEAD /api/v1/uploads/old",
                    "POST /api/v1/uploads",
                    "PATCH /api/v1/uploads/u1 @0",
                    "PATCH /api/v1/uploads/u1 @4",
                    "PATCH /api/v1/uploads/u1 @8",
                ),
                server.requests,
            )
            assertEquals("https://home.example/api/v1/uploads/u1", dao.upload("forgotten")!!.location)
        }

    @Test
    fun anExpiredLocationStartsAgainWithoutAskingIt() =
        runTest {
            val copy = store.copyIn(picked("late.jpg"))
            dao.insert(listOf(row("late", copy, location = "https://home.example/api/v1/uploads/old", expiresAt = clock.now() + 1.days)))
            val queue = queue(backgroundScope)
            network.network.value = null
            backgroundScope.launch { queue.run() }
            queue.awaitState { it == UploadState.Waiting }

            // The phone was offline past the upload's expiry.
            clock.now += 2.days
            network.network.value = "wifi"
            queue.awaitState { it is UploadState.Uploaded }

            assertEquals("POST /api/v1/uploads", server.requests.first())
            assertEquals(emptyList(), server.requestsOf("HEAD"))
        }

    @Test
    fun aFileOverTheLimitFailsWithTheLimitAndCantBeRetried() =
        runTest {
            server.onCreate = { problem(HttpStatusCode.PayloadTooLarge, "Tus-Max-Size" to "1000") }
            val queue = runningQueue()

            queue.add("c1", listOf(picked("huge.mp4")))
            val upload = queue.awaitState { it is UploadState.Failed }

            val failure = assertIs<UploadFailure.TooLarge>((upload.state as UploadState.Failed).failure)
            assertEquals(1000, failure.maxSize)
            assertFalse(failure.retryable)
            assertEquals(1000, queue.maxFileSize.first())
            assertEquals(UploadFailureKinds.TOO_LARGE, dao.upload(upload.id)!!.failure)

            queue.retry(upload.id)
            queue.add("c1", listOf(picked("small.jpg")))
            queue.awaitTray { tray -> tray.size == 2 && tray[1].state is UploadState.Failed }
            assertIs<UploadState.Failed>(queue.uploads("c1").first()[0].state)
            // The retry asked nothing: only the two files' creations.
            assertEquals(2, server.requestsOf("POST").size)
        }

    @Test
    fun storageNearlyFullFailsUntilARetryAfterSpaceIsFreed() =
        runTest {
            server.onCreate = { problem(HttpStatusCode.InsufficientStorage) }
            val queue = runningQueue()

            queue.add("c1", listOf(picked("photo.jpg")))
            val upload = queue.awaitState { it is UploadState.Failed }
            assertEquals(UploadState.Failed(UploadFailure.StorageNearlyFull), upload.state)
            assertTrue(UploadFailure.StorageNearlyFull.retryable)

            server.onCreate = { null }
            queue.retry(upload.id)

            assertEquals(UploadState.Uploaded("file-photo.jpg"), queue.awaitState { it is UploadState.Uploaded }.state)
            assertNull(dao.upload(upload.id)!!.failure)
        }

    @Test
    fun aBusyServerFailsTheUploadWithRetry() =
        runTest {
            server.onCreate = { problem(HttpStatusCode.ServiceUnavailable, "Retry-After" to "30") }
            val queue = runningQueue()

            queue.add("c1", listOf(picked("photo.jpg")))
            val upload = queue.awaitState { it is UploadState.Failed }

            assertEquals(UploadState.Failed(UploadFailure.Failed), upload.state)
            assertTrue(UploadFailure.Failed.retryable)
            assertEquals(UploadFailureKinds.FAILED, dao.upload(upload.id)!!.failure)
        }

    @Test
    fun aFailedUploadStaysFailedAfterARestart() =
        runTest {
            val copy = store.copyIn(picked("huge.mp4"))
            dao.insert(listOf(row("huge", copy).copy(failure = UploadFailureKinds.TOO_LARGE, maxSize = 1000)))
            val queue = queue(backgroundScope)

            queue.resume()

            assertEquals(
                UploadState.Failed(UploadFailure.TooLarge(1000)),
                queue
                    .uploads("c1")
                    .first()
                    .single()
                    .state,
            )
            assertEquals(1000, queue.maxFileSize.first())
            assertEquals(emptyList(), server.requests)
        }

    @Test
    fun discardingTraysDropsTheFilesOfFormsNobodyGoesOnWith() =
        runTest {
            val left = store.copyIn(picked("left.jpg"))
            val kept = store.copyIn(picked("kept.jpg"))
            val sent = store.copyIn(picked("sent.jpg"))
            // Rows a killed app left, which the queue hasn't picked up yet.
            dao.insert(
                listOf(
                    row("left", left).copy(tray = "form/1"),
                    row("kept", kept).copy(tray = "form/2"),
                    row("sent", sent),
                ),
            )
            val queue = queue(backgroundScope)

            queue.discardTrays("form/", except = "form/2")

            assertEquals(setOf("kept", "sent"), dao.all().map { it.id }.toSet())
            assertFalse(File(left.path).exists())
            assertTrue(File(kept.path).exists() && File(sent.path).exists())
        }

    @Test
    fun removingARunningUploadCancelsItOnTheServerAndDeletesItsRowAndCopy() =
        runTest {
            server.onPatch = { _, offset ->
                if (offset == 4L) awaitCancellation()
                null
            }
            val queue = runningQueue()
            queue.add("c1", listOf(picked("photo.jpg")))
            val upload = queue.awaitState { it == UploadState.Uploading(4) }

            queue.remove(upload.id)

            assertEquals(emptyList(), queue.awaitTray { it.isEmpty() })
            // The row and the copy go before the server is told.
            assertEquals("/api/v1/uploads/u1", server.deletes.receive())
            assertNull(dao.upload(upload.id))
            assertFalse(File(upload.cachedPath).exists())
            assertTrue(server.uploads.isEmpty())
        }

    @Test
    fun sentUploadsLeaveTheTrayWithTheirCopies() =
        runTest {
            val queue = runningQueue()
            queue.add("c1", listOf(picked("a.jpg"), picked("b.jpg")))
            val tray = queue.awaitTray { tray -> tray.size == 2 && tray.all { it.state is UploadState.Uploaded } }

            queue.sent("c1", listOf(tray[0].id))

            assertEquals(listOf(tray[1].id), queue.uploads("c1").first().map { it.id })
            assertNull(dao.upload(tray[0].id))
            assertFalse(File(tray[0].cachedPath).exists())
            assertTrue(File(tray[1].cachedPath).exists())
        }

    @Test
    fun runsTwoUploadsAtOnceStartingTheFilesInOrder() =
        runTest {
            val queue = runningQueue()
            val started = mutableListOf<String>()
            backgroundScope.launch {
                // Each file's name once it is seen past Waiting, in tray order within one change.
                queue.uploads("c1").collect { tray ->
                    tray.filter { it.state != UploadState.Waiting && it.name !in started }.forEach { started += it.name }
                }
            }

            queue.add("c1", (1..3).map { picked("file$it.jpg") })
            queue.add("c2", (4..5).map { picked("file$it.jpg") })
            queue.awaitTray { tray -> tray.size == 3 && tray.all { it.state is UploadState.Uploaded } }
            queue.awaitTray("c2") { tray -> tray.size == 2 && tray.all { it.state is UploadState.Uploaded } }

            assertEquals(2, server.mostAtOnce)
            // The first two start together, as do the next two once those are done.
            assertEquals(setOf("file1.jpg", "file2.jpg"), server.createdNames.take(2).toSet())
            assertEquals(setOf("file3.jpg", "file4.jpg"), server.createdNames.subList(2, 4).toSet())
            assertEquals("file5.jpg", server.createdNames.last())
            assertEquals(listOf("file1.jpg", "file2.jpg", "file3.jpg"), started)
        }

    @Test
    fun aLostSignalPausesTheUploadUntilThePhoneIsOnlineAgain() =
        runTest {
            var dropped = false
            server.onPatch = { _, offset ->
                if (offset == 4L && !dropped) {
                    dropped = true
                    network.network.value = null
                    throw IOException("Connection reset")
                }
                null
            }
            val queue = runningQueue()

            queue.add("c1", listOf(picked("photo.jpg")))
            assertEquals(UploadState.Paused(4), queue.awaitState { it is UploadState.Paused }.state)
            assertEquals(4, dao.all().single().uploadOffset)

            network.network.value = "wifi"

            assertEquals(UploadState.Uploaded("file-photo.jpg"), queue.awaitState { it is UploadState.Uploaded }.state)
            assertEquals(
                listOf(
                    "POST /api/v1/uploads",
                    "PATCH /api/v1/uploads/u1 @0",
                    "PATCH /api/v1/uploads/u1 @4",
                    "HEAD /api/v1/uploads/u1",
                    "PATCH /api/v1/uploads/u1 @4",
                    "PATCH /api/v1/uploads/u1 @8",
                ),
                server.requests,
            )
        }

    @Test
    fun signingOutCancelsTheUploadsAndDeletesTheirRowsAndCopies() =
        runTest {
            server.onPatch = { _, _ -> awaitCancellation() }
            val queue = runningQueue()
            queue.add("c1", (1..3).map { picked("file$it.jpg") })
            queue.awaitTray { tray -> tray.count { it.state is UploadState.Uploading } == 2 }

            queue.clear()

            assertEquals(emptyList(), queue.uploads("c1").first())
            assertEquals(emptyList(), dao.all())
            assertEquals(emptyList(), cachedFiles())
        }

    @Test
    fun aCaptureIsDeletedOnceCopied() =
        runTest {
            val capture = picked("capture.jpg")

            val copy = store.copyIn(capture.copy(isCapture = true))

            assertFalse(File(capture.uri).exists())
            assertEquals(FileDescription("capture.jpg", "image/jpeg", 12), copy.description)
            assertTrue(copy.path.endsWith(".jpg"))
        }

    private fun row(
        id: String,
        copy: CachedFile,
        location: String? = null,
        expiresAt: Instant? = null,
    ) = UploadResumeEntity(
        id = id,
        tray = "c1",
        position = 1,
        name = copy.description.name,
        mediaType = copy.description.mediaType,
        size = copy.description.size,
        cachedPath = copy.path,
        location = location,
        uploadOffset = 4,
        expiresAt = expiresAt?.toEpochMilliseconds(),
        fileId = null,
        failure = null,
        maxSize = null,
    )

    private companion object {
        const val CHUNK = 4
    }
}
