package com.nothomealone.data.upload

import com.nothomealone.data.api.problemJsonHeaders
import com.nothomealone.data.api.testApiClient
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.client.request.HttpRequestData
import io.ktor.client.request.HttpResponseData
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import io.ktor.utils.io.ByteReadChannel
import kotlinx.coroutines.test.runTest
import kotlin.io.encoding.Base64
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs

class TusClientTest {
    private val location = "https://home.example/api/v1/uploads/upload-1"
    private val requests = mutableListOf<HttpRequestData>()
    private val chunks = mutableListOf<ByteArray>()

    private fun tusClient(
        chunkSize: Int = TusClient.DEFAULT_CHUNK_SIZE,
        answer: suspend MockRequestHandleScope.(HttpRequestData) -> HttpResponseData,
    ) = TusClient(
        testApiClient { request ->
            requests += request
            answer(request)
        },
        serverOrigin = { "https://home.example" },
        chunkSize = chunkSize,
    )

    @Test
    fun createsAnUploadWithItsLengthAndMetadata() =
        runTest {
            val client =
                tusClient {
                    respond("", HttpStatusCode.Created, headersOf("Location" to listOf(location), "Upload-Expires" to listOf("soon")))
                }

            val upload = client.create(length = 11, fileName = "photo.jpg", fileType = "image/jpeg")

            assertEquals(TusUpload(location = location, expires = "soon"), upload)
            val request = requests.single()
            assertEquals(HttpMethod.Post, request.method)
            assertEquals("/api/v1/uploads", request.url.encodedPath)
            assertEquals("1.0.0", request.headers["Tus-Resumable"])
            assertEquals("11", request.headers["Upload-Length"])
            assertEquals(
                "filename ${Base64.encode("photo.jpg".encodeToByteArray())},filetype ${Base64.encode("image/jpeg".encodeToByteArray())}",
                request.headers["Upload-Metadata"],
            )
        }

    @Test
    fun resolvesTheCreationAndARelativeLocationAgainstTheServersOrigin() =
        runTest {
            val client =
                TusClient(
                    testApiClient { request ->
                        requests += request
                        respond("", HttpStatusCode.Created, headersOf("Location" to listOf("/api/v1/uploads/upload-2")))
                    },
                    serverOrigin = { "https://other.example" },
                )

            val upload = client.create(length = 1, fileName = "photo.jpg", fileType = "image/jpeg")

            assertEquals("https://other.example/api/v1/uploads/upload-2", upload.location)
            assertEquals("https://other.example/api/v1/uploads", requests.single().url.toString())
        }

    @Test
    fun appendsInChunksFromTheConfirmedOffset() =
        runTest {
            val bytes = "hello world".encodeToByteArray()
            val client =
                tusClient(chunkSize = 4) { request ->
                    val chunk = request.body.toByteArray()
                    chunks += chunk
                    val offset = request.headers["Upload-Offset"]!!.toLong() + chunk.size
                    val fileId = if (offset == bytes.size.toLong()) listOf("file-1") else emptyList()
                    respond("", HttpStatusCode.NoContent, headersOf("Upload-Offset" to listOf("$offset"), "Upload-File-Id" to fileId))
                }
            val progress = mutableListOf<Long>()

            val fileId = client.append(location, ByteReadChannel(bytes), onProgress = { progress += it })

            assertEquals("file-1", fileId)
            assertEquals(listOf("0", "4", "8"), requests.map { it.headers["Upload-Offset"] })
            assertEquals(List(3) { HttpMethod.Patch }, requests.map { it.method })
            assertEquals(
                "application/offset+octet-stream",
                requests
                    .first()
                    .body.contentType
                    .toString(),
            )
            assertContentEquals(bytes, chunks.reduce { all, chunk -> all + chunk })
            assertEquals(listOf(4L, 8L, 11L), progress)
        }

    @Test
    fun stopsWhenTheServerTakesAChunkOnlyInPart() =
        runTest {
            val client =
                tusClient(chunkSize = 4) {
                    respond("", HttpStatusCode.NoContent, headersOf("Upload-Offset" to listOf("2")))
                }

            val exception = assertFailsWith<IllegalStateException> { client.append(location, ByteReadChannel("hello world")) }

            assertEquals("The server took the upload to byte 2, not 4", exception.message)
            assertEquals(1, requests.size)
        }

    @Test
    fun readsTheOffset() =
        runTest {
            val client =
                tusClient {
                    respond(
                        "",
                        HttpStatusCode.OK,
                        headersOf(
                            "Upload-Offset" to listOf("4"),
                            "Upload-Length" to listOf("11"),
                            "Upload-Expires" to listOf("Wed, 23 Dec 2026 10:00:00 GMT"),
                        ),
                    )
                }

            val offset = client.offset(location)

            assertEquals(TusOffset(offset = 4, length = 11, fileId = null, expires = "Wed, 23 Dec 2026 10:00:00 GMT"), offset)
            assertEquals(1_798_020_000_000, uploadExpiresMillis(offset.expires))
            assertEquals(HttpMethod.Head, requests.single().method)
            assertEquals("1.0.0", requests.single().headers["Tus-Resumable"])
        }

    @Test
    fun cancels() =
        runTest {
            val client = tusClient { respond("", HttpStatusCode.NoContent) }

            client.cancel(location)

            assertEquals(HttpMethod.Delete, requests.single().method)
            assertEquals(location, requests.single().url.toString())
        }

    @Test
    fun answersTooLargeWithTheServersLimit() =
        runTest {
            val client =
                tusClient {
                    respond(
                        """{"type":"about:blank","title":"Too large","status":413}""",
                        HttpStatusCode.PayloadTooLarge,
                        headersOf("Content-Type" to listOf("application/problem+json"), "Tus-Max-Size" to listOf("1000")),
                    )
                }

            val exception = assertFailsWith<TusException.UploadTooLarge> { client.create(2000, "a.mp4", "video/mp4") }

            assertEquals(1000, exception.maxSize)
        }

    @Test
    fun answersStorageNearlyFull() =
        runTest {
            val client = tusClient { problem(HttpStatusCode.InsufficientStorage) }

            assertFailsWith<TusException.StorageNearlyFull> { client.create(10, "a.jpg", "image/jpeg") }
        }

    @Test
    fun answersUnavailable() =
        runTest {
            val client = tusClient { problem(HttpStatusCode.ServiceUnavailable) }

            val exception = assertFailsWith<TusException> { client.offset(location) }

            assertIs<TusException.Unavailable>(exception)
        }

    @Test
    fun answersGoneForALocationTheServerNoLongerKnows() =
        runTest {
            val client = tusClient { problem(HttpStatusCode.NotFound) }

            assertFailsWith<TusException.UploadGone> { client.offset(location) }
            assertFailsWith<TusException.UploadGone> { client.append(location, ByteReadChannel("hello")) }
        }

    @Test
    fun answersAnOffsetMismatchOnAConflict() =
        runTest {
            val client = tusClient { problem(HttpStatusCode.Conflict) }

            assertFailsWith<TusOffsetMismatchException> { client.append(location, ByteReadChannel("hello"), offset = 4) }
        }

    @Test
    fun readsNoExpiryFromSomethingElseThanAnHttpDate() {
        assertEquals(null, uploadExpiresMillis("soon"))
        assertEquals(null, uploadExpiresMillis(null))
    }

    private fun MockRequestHandleScope.problem(status: HttpStatusCode) =
        respond("""{"type":"about:blank","title":"${status.description}","status":${status.value}}""", status, problemJsonHeaders)
}
