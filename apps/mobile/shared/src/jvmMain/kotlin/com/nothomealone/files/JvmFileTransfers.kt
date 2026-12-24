package com.nothomealone.files

import io.ktor.client.HttpClient
import io.ktor.client.request.prepareGet
import io.ktor.client.statement.bodyAsChannel
import io.ktor.utils.io.jvm.javaio.copyTo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

/**
 * The tests' [FileTransfers]: a saved file goes into [folder], as into Downloads, and a shared one is
 * downloaded there too, as there is no share sheet to hand it to.
 */
class JvmFileTransfers(
    private val httpClient: HttpClient,
    private val folder: File,
) : FileTransfers {
    override suspend fun save(
        url: String,
        name: String,
        mediaType: String,
    ): SaveOutcome {
        download(url, File(folder, name))
        return SaveOutcome.Downloads
    }

    override suspend fun share(
        url: String,
        name: String,
    ) = download(url, File(folder, "shared-$name"))

    override suspend fun open(
        url: String,
        name: String,
        mediaType: String,
    ): Boolean {
        download(url, File(openedFolder.apply { mkdirs() }, name))
        return true
    }

    override suspend fun deleteOpened() {
        withContext(Dispatchers.IO) { openedFolder.deleteRecursively() }
    }

    private val openedFolder: File get() = File(folder, "opened")

    private suspend fun download(
        url: String,
        file: File,
    ) = withContext(Dispatchers.IO) {
        httpClient.prepareGet(url).execute { response -> file.outputStream().use { response.bodyAsChannel().copyTo(it) } }
        Unit
    }
}
