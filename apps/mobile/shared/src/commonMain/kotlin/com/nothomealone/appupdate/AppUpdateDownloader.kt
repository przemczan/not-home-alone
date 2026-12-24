package com.nothomealone.appupdate

import io.ktor.client.HttpClient
import io.ktor.client.request.get
import io.ktor.client.request.prepareGet
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsBytes
import io.ktor.client.statement.bodyAsChannel
import io.ktor.http.contentLength
import io.ktor.http.isSuccess
import io.ktor.utils.io.readAvailable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.IO
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext
import kotlinx.io.buffered
import kotlinx.io.files.Path
import kotlinx.io.files.SystemFileSystem

/** The folder downloaded APKs wait in until they are installed: the app's cache, emptied after every try. */
class AppUpdateCache(
    val directory: Path,
) {
    /** Deletes every APK downloaded before. */
    suspend fun clear() =
        withContext(Dispatchers.IO) {
            if (!SystemFileSystem.exists(directory)) return@withContext
            SystemFileSystem.list(directory).forEach { SystemFileSystem.delete(it, mustExist = false) }
        }

    internal suspend fun fileFor(name: String): Path =
        withContext(Dispatchers.IO) {
            SystemFileSystem.createDirectories(directory)
            Path(directory, name)
        }
}

/** How much of an APK is downloaded, in bytes; [total] is null while its size is unknown. */
data class DownloadProgress(
    val received: Long,
    val total: Long?,
)

/**
 * Downloads a release's APK and proves it is the one the release signed (docs/mobile-app/decisions/0026):
 * `SHA256SUMS.sig` must verify against [pinnedKeys], then the APK's SHA-256 must be the one `SHA256SUMS`
 * lists. Anything else throws [ReleaseVerificationException] and leaves no APK behind.
 */
class AppUpdateDownloader(
    private val client: HttpClient,
    private val pinnedKeys: List<ReleaseSigningKey>,
    private val cache: AppUpdateCache,
) {
    /** The verified APK of [release], in [cache]; [onProgress] hears how much is downloaded. */
    suspend fun download(
        release: AppRelease,
        onProgress: (DownloadProgress) -> Unit = {},
    ): Path {
        val checksums = bytesOf(release.checksums)
        verifyChecksumsSignature(checksums, bytesOf(release.checksumsSignature).decodeToString(), pinnedKeys)
        val expected = checksumOf(checksums.decodeToString(), release.apk.name)
        cache.clear()
        val apk = cache.fileFor(release.apk.name)
        try {
            val actual = client.prepareGet(release.apk.url).execute { response -> save(response, release.apk, apk, onProgress) }
            if (actual != expected) {
                throw ReleaseVerificationException(
                    ReleaseVerificationFailure.HashMismatch,
                    "${release.apk.name}'s SHA-256 is $actual, not the $expected $CHECKSUMS_NAME lists",
                )
            }
        } catch (exception: Throwable) {
            // Also when the download is cancelled, as when the member leaves the screen.
            withContext(NonCancellable) { cache.clear() }
            throw exception
        }
        return apk
    }

    private suspend fun bytesOf(file: ReleaseFile): ByteArray {
        val response = client.get(file.url)
        requireFile(response, file)
        return response.bodyAsBytes()
    }

    /** Writes [response]'s body to [target] as it arrives, and answers its SHA-256 in lower-case hex. */
    private suspend fun save(
        response: HttpResponse,
        file: ReleaseFile,
        target: Path,
        onProgress: (DownloadProgress) -> Unit,
    ): String {
        requireFile(response, file)
        val total = response.contentLength()?.takeIf { it > 0 }
        val channel = response.bodyAsChannel()
        val hash = newSha256()
        val buffer = ByteArray(BUFFER_SIZE)
        var received = 0L
        onProgress(DownloadProgress(received, total))
        // Off the main thread: an APK is tens of megabytes to write and hash.
        withContext(Dispatchers.IO) {
            SystemFileSystem.sink(target).buffered().use { sink ->
                while (true) {
                    val read = channel.readAvailable(buffer)
                    if (read == -1) break
                    hash.update(buffer, 0, read)
                    sink.write(buffer, 0, read)
                    received += read
                    onProgress(DownloadProgress(received, total))
                }
            }
        }
        return hash.digest().toHexString()
    }

    private fun requireFile(
        response: HttpResponse,
        file: ReleaseFile,
    ) {
        if (!response.status.isSuccess()) {
            throw ReleaseVerificationException(
                ReleaseVerificationFailure.MissingFile,
                "GitHub answered ${response.status.value} for ${file.name}",
            )
        }
    }

    private companion object {
        const val BUFFER_SIZE = 64 * 1024
    }
}
