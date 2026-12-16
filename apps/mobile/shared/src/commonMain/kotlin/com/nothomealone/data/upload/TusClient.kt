package com.nothomealone.data.upload

import com.nothomealone.data.api.ApiProblemException
import io.ktor.client.HttpClient
import io.ktor.client.request.HttpRequestBuilder
import io.ktor.client.request.delete
import io.ktor.client.request.head
import io.ktor.client.request.header
import io.ktor.client.request.patch
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.URLBuilder
import io.ktor.http.fromHttpToGmtDate
import io.ktor.http.takeFrom
import io.ktor.utils.io.ByteReadChannel
import io.ktor.utils.io.readAvailable
import kotlin.io.encoding.Base64

/**
 * A tus 1.0.0 client for the server's `/api/v1/uploads` (docs/mobile-app/decisions/0005): creation,
 * chunked append, offset and termination. It runs on the app's HTTP client, so requests carry the bearer
 * token, and keeps no state: a caller that resumes keeps the location and asks [offset] where to go on from.
 * The app's client has no base URL, so [serverOrigin] gives the signed-in server's, which the creation's
 * request and its relative `Location` resolve against. The generated `appendToUpload` isn't used, as it
 * holds the whole body in memory.
 */
class TusClient(
    private val client: HttpClient,
    private val serverOrigin: () -> String,
    private val chunkSize: Int = DEFAULT_CHUNK_SIZE,
) {
    /** Starts an upload of [length] bytes and answers where to send them. */
    suspend fun create(
        length: Long,
        fileName: String,
        fileType: String,
    ): TusUpload =
        mapProblems(atLocation = false) {
            val response =
                client.post(resolve(UPLOADS_PATH)) {
                    tusHeaders()
                    header(UPLOAD_LENGTH, length)
                    header(UPLOAD_METADATA, uploadMetadata("filename" to fileName, "filetype" to fileType))
                }
            TusUpload(
                location = resolve(checkNotNull(response.headers[HttpHeaders.Location]) { "The upload's creation answered no Location" }),
                expires = response.headers[UPLOAD_EXPIRES],
            )
        }

    /**
     * Sends [source] from [offset] on, [chunkSize] bytes per request, and answers the stored file's id once
     * the last chunk is in. [onProgress] gets the offset the server confirmed after each chunk. When the
     * server's offset isn't where a chunk was sent from or took it to, it fails with
     * [TusOffsetMismatchException]: ask [offset] and send again from there.
     */
    suspend fun append(
        location: String,
        source: ByteReadChannel,
        offset: Long = 0,
        onProgress: suspend (Long) -> Unit = {},
    ): String =
        mapProblems {
            var confirmedOffset = offset
            val buffer = ByteArray(chunkSize)
            var fileId: String? = null
            while (fileId == null) {
                val chunk = buffer.copyOf(source.readChunk(buffer))
                check(chunk.isNotEmpty()) { "The file ended at byte $confirmedOffset, before the upload was complete" }
                val response = sendChunk(location, confirmedOffset, chunk)
                val sentTo = confirmedOffset + chunk.size
                confirmedOffset = response.uploadOffset()
                // The source can't rewind, so a chunk taken only in part would put the next one at the wrong place.
                if (confirmedOffset != sentTo) {
                    throw TusOffsetMismatchException("The server took the upload to byte $confirmedOffset, not $sentTo")
                }
                onProgress(confirmedOffset)
                fileId = response.headers[UPLOAD_FILE_ID]
            }
            fileId
        }

    /** Where an upload stands, to resume it from there. */
    suspend fun offset(location: String): TusOffset =
        mapProblems {
            val response = client.head(location) { tusHeaders() }
            TusOffset(
                offset = response.uploadOffset(),
                length = response.headers[UPLOAD_LENGTH]?.toLong(),
                fileId = response.headers[UPLOAD_FILE_ID],
                expires = response.headers[UPLOAD_EXPIRES],
            )
        }

    /** Cancels an upload: the server discards the bytes it holds. */
    suspend fun cancel(location: String) {
        mapProblems { client.delete(location) { tusHeaders() } }
    }

    private suspend fun sendChunk(
        location: String,
        offset: Long,
        chunk: ByteArray,
    ): HttpResponse =
        client.patch(location) {
            tusHeaders()
            header(UPLOAD_OFFSET, offset)
            header(HttpHeaders.ContentType, OFFSET_OCTET_STREAM)
            setBody(chunk)
        }

    /** [reference] as an absolute URL on the server: a path takes the server's origin, a full URL stays. */
    private fun resolve(reference: String): String = URLBuilder(serverOrigin()).takeFrom(reference).buildString()

    private fun HttpRequestBuilder.tusHeaders() {
        header(TUS_RESUMABLE, TUS_VERSION)
    }

    private fun HttpResponse.uploadOffset(): Long =
        checkNotNull(headers[UPLOAD_OFFSET]?.toLong()) { "The server answered no Upload-Offset" }

    /** Turns the answers a caller acts on into [TusException]s; [atLocation], a request to an upload's own location. */
    private suspend fun <T> mapProblems(
        atLocation: Boolean = true,
        block: suspend () -> T,
    ): T =
        try {
            block()
        } catch (exception: ApiProblemException) {
            throw exception.toTusException(atLocation) ?: exception
        }

    companion object {
        const val DEFAULT_CHUNK_SIZE: Int = 5 * 1024 * 1024
        private const val UPLOADS_PATH = "/api/v1/uploads"
        private const val TUS_VERSION = "1.0.0"
        private const val TUS_RESUMABLE = "Tus-Resumable"
        private const val UPLOAD_LENGTH = "Upload-Length"
        private const val UPLOAD_OFFSET = "Upload-Offset"
        private const val UPLOAD_METADATA = "Upload-Metadata"
        private const val UPLOAD_EXPIRES = "Upload-Expires"
        private const val UPLOAD_FILE_ID = "Upload-File-Id"
        internal const val TUS_MAX_SIZE = "Tus-Max-Size"
        private val OFFSET_OCTET_STREAM = ContentType("application", "offset+octet-stream").toString()
    }
}

/** A created upload: [location] is where its bytes go, [expires] when the server forgets it (an HTTP date). */
data class TusUpload(
    val location: String,
    val expires: String?,
)

/** Where an upload stands: [fileId] is set once it is complete; [expires] when the server forgets it (an HTTP date). */
data class TusOffset(
    val offset: Long,
    val length: Long?,
    val fileId: String?,
    val expires: String? = null,
)

/**
 * The server's offset isn't where the client sent from (a `409`), or it took a chunk only in part: the
 * upload goes on from the offset [TusClient.offset] answers.
 */
class TusOffsetMismatchException(
    message: String,
    cause: Throwable? = null,
) : IllegalStateException(message, cause)

/** [expires], an HTTP date such as `Upload-Expires`, in epoch milliseconds; null when it isn't one. */
fun uploadExpiresMillis(expires: String?): Long? = expires?.let { runCatching { it.fromHttpToGmtDate().timestamp }.getOrNull() }

/** The upload failures a screen tells the member about, each with what it needs to say so. */
sealed class TusException(
    val problem: ApiProblemException,
) : Exception(problem.message, problem) {
    /** Over the instance's file size limit; [maxSize] is the limit in bytes, from `Tus-Max-Size`. */
    class UploadTooLarge(
        problem: ApiProblemException,
        val maxSize: Long?,
    ) : TusException(problem)

    /** The server's free space would fall under its reserve. */
    class StorageNearlyFull(
        problem: ApiProblemException,
    ) : TusException(problem)

    /** The server can't take uploads now, such as during a backup; worth trying again later. */
    class Unavailable(
        problem: ApiProblemException,
    ) : TusException(problem)

    /** The upload's location is gone (`404` or `410`): it expired or was cancelled, so its bytes are lost. */
    class UploadGone(
        problem: ApiProblemException,
    ) : TusException(problem)
}

private fun ApiProblemException.toTusException(atLocation: Boolean): Exception? =
    when (problem.status) {
        HttpStatusCode.PayloadTooLarge.value -> {
            TusException.UploadTooLarge(this, headers[TusClient.TUS_MAX_SIZE]?.toLongOrNull())
        }

        HttpStatusCode.InsufficientStorage.value -> {
            TusException.StorageNearlyFull(this)
        }

        HttpStatusCode.ServiceUnavailable.value -> {
            TusException.Unavailable(this)
        }

        HttpStatusCode.NotFound.value, HttpStatusCode.Gone.value -> {
            if (atLocation) TusException.UploadGone(this) else null
        }

        HttpStatusCode.Conflict.value -> {
            if (atLocation) TusOffsetMismatchException("The server's offset isn't where the chunk was sent from", this) else null
        }

        else -> {
            null
        }
    }

/** Fills [buffer] as far as the source goes, so every chunk but the last is whole; 0 at the end. */
private suspend fun ByteReadChannel.readChunk(buffer: ByteArray): Int {
    var filled = 0
    while (filled < buffer.size) {
        val read = readAvailable(buffer, filled, buffer.size - filled)
        if (read == -1) break
        filled += read
    }
    return filled
}

/** tus metadata: comma-separated `key base64value` pairs. */
private fun uploadMetadata(vararg pairs: Pair<String, String>): String =
    pairs.joinToString(",") { (key, value) -> "$key ${Base64.encode(value.encodeToByteArray())}" }
