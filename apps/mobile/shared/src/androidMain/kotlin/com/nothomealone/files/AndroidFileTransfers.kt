package com.nothomealone.files

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import android.provider.MediaStore
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.RequiresApi
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.lifecycleScope
import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.platform.ShownActivity
import io.ktor.client.HttpClient
import io.ktor.client.request.prepareGet
import io.ktor.client.statement.bodyAsChannel
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.utils.io.jvm.javaio.copyTo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.io.OutputStream
import kotlin.coroutines.resume

/**
 * [FileTransfers] on Android, with no storage permission.
 *
 * - **Save**, on Android 10 and later, writes into `MediaStore.Downloads`, hidden as pending until the
 *   last byte is written and removed if the download fails. Android 8 and 9 have no Downloads an app may
 *   write to without the storage permission, so the system's save dialog asks where, and the file goes
 *   there through the document it makes.
 * - **Share** downloads into the cache folder `chat-shares/`, one file at a time, and hands it to the share
 *   sheet through [com.nothomealone.files.SharedFileProvider], with read access for the app
 *   picked only. The folder empties at the next share and on sign-out.
 * - **Open** downloads into the cache folder `opened-files/` and hands the copy to the phone's app for its type,
 *   to read only. The folder empties once the member is back in the app, at its next start and on sign-out.
 *
 * Both stream through [httpClient], so the bearer token goes along and nothing is held in memory whole.
 */
class AndroidFileTransfers(
    private val context: Context,
    private val httpClient: HttpClient,
    private val shownActivity: ShownActivity,
) : FileTransfers,
    SignOutCleaner {
    override suspend fun save(
        url: String,
        name: String,
        mediaType: String,
    ): SaveOutcome =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            saveToDownloads(url, name, mediaType)
            SaveOutcome.Downloads
        } else {
            val document = chooseDocument(name, mediaType) ?: return SaveOutcome.Cancelled
            try {
                writeTo(document, url)
            } catch (exception: Exception) {
                // An empty document the member just named is no use to them.
                runCatching { DocumentsContract.deleteDocument(context.contentResolver, document) }
                throw exception
            }
            SaveOutcome.ChosenPlace
        }

    override suspend fun share(
        url: String,
        name: String,
    ) {
        val folder = sharesFolder()
        val (file, contentType) =
            withContext(Dispatchers.IO) {
                folder.deleteRecursively()
                folder.mkdirs()
                download(url) { type, body ->
                    val target = File(folder, sharedName(name, type))
                    target.outputStream().use { body(it) }
                    target to type
                }
            }
        val uri = CaptureFiles.uriOf(context, file)
        val send =
            Intent(Intent.ACTION_SEND)
                .setType(contentType?.withoutParameters()?.toString() ?: GENERIC_TYPE)
                .putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        // The chooser passes the grant on only through the clip.
        send.clipData = ClipData.newRawUri(file.name, uri)
        val chooser = Intent.createChooser(send, null).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        // The app takes shares itself, but not its own: the image is already in chat.
        context.packageManager.getLaunchIntentForPackage(context.packageName)?.component?.let {
            chooser.putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, arrayOf(it))
        }
        val activity = shownActivity.current
        if (activity == null) chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        withContext(Dispatchers.Main) { (activity ?: context).startActivity(chooser) }
    }

    override suspend fun clear() {
        withContext(Dispatchers.IO) { sharesFolder().deleteRecursively() }
        deleteOpened()
    }

    override suspend fun open(
        url: String,
        name: String,
        mediaType: String,
    ): Boolean {
        val folder = openedFolder()
        val file =
            withContext(Dispatchers.IO) {
                folder.deleteRecursively()
                folder.mkdirs()
                try {
                    download(url) { type, body ->
                        File(folder, sharedName(name, type)).also { target -> target.outputStream().use { body(it) } }
                    }
                } catch (exception: Exception) {
                    folder.deleteRecursively()
                    throw exception
                }
            }
        val uri = CaptureFiles.uriOf(context, file)
        val view =
            Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, mediaType)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        val opened =
            withContext(Dispatchers.Main) {
                val activity = shownActivity.current
                if (activity == null) view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                try {
                    (activity ?: context).startActivity(view)
                    (activity as? ComponentActivity)?.let(::deleteOpenedOnReturn)
                    true
                } catch (_: ActivityNotFoundException) {
                    false
                }
            }
        if (!opened) deleteOpened()
        return opened
    }

    override suspend fun deleteOpened() {
        withContext(Dispatchers.IO) { openedFolder().deleteRecursively() }
    }

    /** Deletes the opened copy once [activity], which the other app covers, is resumed. */
    private fun deleteOpenedOnReturn(activity: ComponentActivity) {
        var left = false
        activity.lifecycle.addObserver(
            object : LifecycleEventObserver {
                override fun onStateChanged(
                    source: LifecycleOwner,
                    event: Lifecycle.Event,
                ) {
                    if (event == Lifecycle.Event.ON_PAUSE) left = true
                    if (event == Lifecycle.Event.ON_RESUME && left) {
                        source.lifecycle.removeObserver(this)
                        source.lifecycleScope.launch { deleteOpened() }
                    }
                }
            },
        )
    }

    @RequiresApi(Build.VERSION_CODES.Q)
    private suspend fun saveToDownloads(
        url: String,
        name: String,
        mediaType: String,
    ) = withContext(Dispatchers.IO) {
        val resolver = context.contentResolver
        val pending =
            ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                put(MediaStore.MediaColumns.MIME_TYPE, mediaType)
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
        val item = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, pending) ?: throw IOException("Downloads refused $name")
        try {
            val output = resolver.openOutputStream(item) ?: throw IOException("Downloads gave no stream for $name")
            output.use { stream -> download(url) { _, body -> body(stream) } }
            resolver.update(item, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
        } catch (exception: Exception) {
            resolver.delete(item, null, null)
            throw exception
        }
    }

    private suspend fun writeTo(
        document: Uri,
        url: String,
    ) = withContext(Dispatchers.IO) {
        val output = context.contentResolver.openOutputStream(document) ?: throw IOException("No stream for $document")
        output.use { stream -> download(url) { _, body -> body(stream) } }
    }

    /**
     * The system's save dialog, from the activity on screen, for a new document named [name]; null when the
     * member closes it, when no activity is there to show it, or when that activity is destroyed before it answers.
     */
    private suspend fun chooseDocument(
        name: String,
        mediaType: String,
    ): Uri? =
        withContext(Dispatchers.Main) {
            val activity = shownActivity.current as? ComponentActivity ?: return@withContext null
            suspendCancellableCoroutine { continuation ->
                // Registered for this one result, outside composition, so the view model's call can wait for it.
                var finish: (Uri?) -> Unit = {}
                val launcher =
                    activity.activityResultRegistry.register(SAVE_KEY, ActivityResultContracts.CreateDocument(mediaType)) { uri ->
                        finish(uri)
                    }
                // The answer comes only to this activity's registry: once the activity is destroyed, as on a
                // rotation while the dialog is open, none will, so the save ends as closed rather than waiting on.
                val destroyed = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_DESTROY) finish(null) }
                finish = { uri ->
                    launcher.unregister()
                    activity.lifecycle.removeObserver(destroyed)
                    if (continuation.isActive) continuation.resume(uri)
                }
                activity.lifecycle.addObserver(destroyed)
                // The lifecycle is the main thread's only, and cancelling may come from another.
                continuation.invokeOnCancellation { activity.runOnUiThread { finish(null) } }
                launcher.launch(name)
            }
        }

    /** Streams the answer to a GET of [url] into what [write] opens, with its content type. */
    private suspend fun <T> download(
        url: String,
        write: suspend (contentType: ContentType?, body: suspend (OutputStream) -> Unit) -> T,
    ): T =
        httpClient.prepareGet(url).execute { response ->
            val contentType = response.headers[HttpHeaders.ContentType]?.let { runCatching { ContentType.parse(it) }.getOrNull() }
            val channel = response.bodyAsChannel()
            write(contentType) { output -> channel.copyTo(output) }
        }

    private fun sharesFolder(): File = File(context.cacheDir, SHARES_FOLDER)

    private fun openedFolder(): File = File(context.cacheDir, OPENED_FOLDER)

    private companion object {
        const val SHARES_FOLDER = "chat-shares"
        const val OPENED_FOLDER = "opened-files"
        const val SAVE_KEY = "chat-save-original"
        const val GENERIC_TYPE = "application/octet-stream"
    }
}

/**
 * The shared file's name: the sender's [name], without the folders a name mustn't carry, with the
 * extension of what the server sent, as a display copy is WebP whatever the original was.
 */
internal fun sharedName(
    name: String,
    contentType: ContentType?,
): String {
    val safe = name.replace(UNSAFE_IN_NAME, "_").trim().ifEmpty { "file" }
    val extension = contentType?.let { EXTENSIONS[it.withoutParameters().toString().lowercase()] } ?: return safe
    val base = safe.substringBeforeLast('.', safe).ifEmpty { safe }
    return "$base.$extension"
}

private val UNSAFE_IN_NAME = Regex("[/\\\\:*?\"<>|\\x00-\\x1f]")

/** The types the server's copies come in (docs/chat/decisions/0014); an original keeps its own name. */
private val EXTENSIONS = mapOf("image/webp" to "webp", "image/jpeg" to "jpg", "image/png" to "png")
