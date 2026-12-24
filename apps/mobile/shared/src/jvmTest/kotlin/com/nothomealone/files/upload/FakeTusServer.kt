package com.nothomealone.files.upload

import com.nothomealone.data.api.problemJsonHeaders
import com.nothomealone.data.api.testApiClient
import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.client.request.HttpRequestData
import io.ktor.client.request.HttpResponseData
import io.ktor.http.Headers
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.channels.Channel
import java.io.ByteArrayOutputStream
import kotlin.io.encoding.Base64

/**
 * A tus server on Ktor's MockEngine, as the server's `/api/v1/uploads` behaves: each created upload keeps
 * its offset and bytes by location, a `PATCH` from another offset answers `409`, and a location unknown or
 * cancelled answers `404`. The hooks change one answer for a test; they run on the engine's threads.
 */
class FakeTusServer {
    class StoredUpload(
        val name: String,
        val length: Long,
    ) {
        val bytes = ByteArrayOutputStream()
        val offset: Long get() = bytes.size().toLong()
        val fileId: String? get() = if (offset == length) "file-$name" else null
    }

    private val lock = Any()
    private var created = 0
    private val active = mutableSetOf<String>()

    /** The uploads by their location's path. */
    val uploads = mutableMapOf<String, StoredUpload>()

    /** Every request, as `METHOD path` or `PATCH path @offset`. */
    val requests = mutableListOf<String>()

    /** The created uploads' names, in the order they were created. */
    val createdNames = mutableListOf<String>()

    /** The paths of the uploads cancelled, as they are. */
    val deletes = Channel<String>(Channel.UNLIMITED)

    /** The most uploads that were part-way through their `PATCH`es at once. */
    var mostAtOnce = 0
        private set

    /** The `Upload-Expires` a creation answers. */
    var expires: String? = "Wed, 23 Dec 2026 10:00:00 GMT"

    /** Answers a creation instead of the server, when it answers non-null. */
    var onCreate: suspend MockRequestHandleScope.(name: String) -> HttpResponseData? = { null }

    /** Runs before a `PATCH` is taken; answers instead of the server when non-null. */
    var onPatch: suspend MockRequestHandleScope.(path: String, offset: Long) -> HttpResponseData? = { _, _ -> null }

    /** How many bytes of each chunk the server takes; all of them unless a test says otherwise. */
    var takes: (path: String, offset: Long, size: Int) -> Int = { _, _, size -> size }

    val client: HttpClient = testApiClient { request -> answer(request) }

    fun requestsOf(method: String): List<String> = synchronized(lock) { requests.filter { it.startsWith("$method ") } }

    private suspend fun MockRequestHandleScope.answer(request: HttpRequestData): HttpResponseData {
        val path = request.url.encodedPath
        return when (request.method.value) {
            "POST" -> create(request)
            "HEAD" -> offset(path)
            "PATCH" -> patch(request, path)
            "DELETE" -> delete(path)
            else -> respond("", HttpStatusCode.MethodNotAllowed)
        }
    }

    private suspend fun MockRequestHandleScope.create(request: HttpRequestData): HttpResponseData {
        val name = metadata(request.headers)["filename"].orEmpty()
        synchronized(lock) { requests += "POST ${request.url.encodedPath}" }
        onCreate(name)?.let { return it }
        val path =
            synchronized(lock) {
                created += 1
                createdNames += name
                "/api/v1/uploads/u$created".also { uploads[it] = StoredUpload(name, request.headers["Upload-Length"]!!.toLong()) }
            }
        return respond("", HttpStatusCode.Created, headers("Location" to path, "Upload-Expires" to expires))
    }

    private fun MockRequestHandleScope.offset(path: String): HttpResponseData {
        val upload =
            synchronized(lock) {
                requests += "HEAD $path"
                uploads[path]
            } ?: return gone()
        return respond(
            "",
            HttpStatusCode.OK,
            headers(
                "Upload-Offset" to "${upload.offset}",
                "Upload-Length" to "${upload.length}",
                "Upload-File-Id" to upload.fileId,
                "Upload-Expires" to expires,
            ),
        )
    }

    private suspend fun MockRequestHandleScope.patch(
        request: HttpRequestData,
        path: String,
    ): HttpResponseData {
        val offset = request.headers["Upload-Offset"]!!.toLong()
        synchronized(lock) { requests += "PATCH $path @$offset" }
        onPatch(path, offset)?.let { return it }
        val chunk = request.body.toByteArray()
        val upload = synchronized(lock) { uploads[path] } ?: return gone()
        synchronized(lock) {
            if (upload.offset != offset) return problem(HttpStatusCode.Conflict)
            active += path
            mostAtOnce = maxOf(mostAtOnce, active.size)
        }
        // Long enough for the uploads running together to overlap.
        Thread.sleep(PATCH_MILLIS)
        val headers =
            synchronized(lock) {
                upload.bytes.write(chunk, 0, takes(path, offset, chunk.size))
                if (upload.fileId != null) active -= path
                headers("Upload-Offset" to "${upload.offset}", "Upload-File-Id" to upload.fileId, "Upload-Expires" to expires)
            }
        return respond("", HttpStatusCode.NoContent, headers)
    }

    private fun MockRequestHandleScope.delete(path: String): HttpResponseData {
        val upload =
            synchronized(lock) {
                requests += "DELETE $path"
                active -= path
                uploads.remove(path)
            }
        deletes.trySend(path)
        return if (upload == null) gone() else respond("", HttpStatusCode.NoContent)
    }

    private fun MockRequestHandleScope.gone() = problem(HttpStatusCode.NotFound)

    private fun headers(vararg pairs: Pair<String, String?>): Headers =
        headersOf(*pairs.mapNotNull { (name, value) -> value?.let { name to listOf(it) } }.toTypedArray())

    private fun metadata(headers: Headers): Map<String, String> =
        headers["Upload-Metadata"]
            .orEmpty()
            .split(",")
            .mapNotNull { pair ->
                val (key, value) = pair.split(" ").takeIf { it.size == 2 } ?: return@mapNotNull null
                key to Base64.decode(value).decodeToString()
            }.toMap()

    companion object {
        const val PATCH_MILLIS = 10L
    }
}

/** The server's problem answer with [status], and [headers] besides. */
fun MockRequestHandleScope.problem(
    status: HttpStatusCode,
    vararg headers: Pair<String, String>,
): HttpResponseData {
    val all = problemJsonHeaders.entries().map { it.key to it.value } + headers.map { (name, value) -> name to listOf(value) }
    return respond(
        """{"type":"about:blank","title":"${status.description}","status":${status.value}}""",
        status,
        headersOf(*all.toTypedArray()),
    )
}
