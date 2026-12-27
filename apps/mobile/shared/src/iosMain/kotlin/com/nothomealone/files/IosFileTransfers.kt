package com.nothomealone.files

import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.files.upload.DocumentsAnswer
import com.nothomealone.platform.SystemSheet
import com.nothomealone.platform.answerOfSheet
import com.nothomealone.platform.appCacheFolder
import com.nothomealone.platform.closeSheet
import com.nothomealone.platform.showOverApp
import io.ktor.client.HttpClient
import io.ktor.client.request.prepareGet
import io.ktor.client.statement.bodyAsChannel
import io.ktor.http.ContentType
import io.ktor.http.contentType
import io.ktor.utils.io.readTo
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.IO
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.io.files.Path
import kotlinx.io.files.SystemFileSystem
import platform.Foundation.NSURL
import platform.QuickLook.QLPreviewController
import platform.QuickLook.QLPreviewControllerDataSourceProtocol
import platform.QuickLook.QLPreviewControllerDelegateProtocol
import platform.QuickLook.QLPreviewItemProtocol
import platform.UIKit.UIActivityViewController
import platform.UIKit.UIDocumentPickerViewController
import platform.UniformTypeIdentifiers.UTType
import platform.darwin.NSObject

/**
 * [FileTransfers] on iOS. Each downloads through [httpClient], so the bearer token goes along and nothing is held in
 * memory whole, into a cache folder of its kind.
 *
 * - **Save** asks where in the Files app, and moves the file there.
 * - **Share** opens the system's share sheet. The app picked may read the file after the sheet closed, so the copy
 *   stays until the next share or sign-out.
 * - **Open** shows the file over the app, in the system's preview. The copy goes when the preview closes.
 */
internal class IosFileTransfers(
    private val httpClient: HttpClient,
    private val scope: CoroutineScope,
) : FileTransfers,
    SignOutCleaner {
    private val savesFolder = Path(appCacheFolder, "chat-saves")
    private val sharesFolder = Path(appCacheFolder, "chat-shares")
    private val openedFolder = Path(appCacheFolder, "opened-files")

    /** The preview on screen, kept here as the system doesn't keep what it asks for the file. Main thread only. */
    private var preview: FilePreview? = null

    init {
        // One left by an app that iOS ended while the member chose where to save it.
        deleteAll(savesFolder)
    }

    override suspend fun save(
        url: String,
        name: String,
        mediaType: String,
    ): SaveOutcome {
        // An original keeps its own name.
        val file = withContext(Dispatchers.IO) { newFileIn(savesFolder, openableName(sharedName(name, contentType = null), mediaType)) }
        try {
            download(url) { file }
            val places =
                answerOfSheet(backedOut = emptyList<NSURL>()) { answer ->
                    val delegate = DocumentsAnswer(answer)
                    val picker = UIDocumentPickerViewController(forExportingURLs = listOf(file.url), asCopy = false)
                    picker.delegate = delegate
                    SystemSheet(picker, delegate)
                }
            return if (places.isEmpty()) SaveOutcome.Cancelled else SaveOutcome.ChosenPlace
        } finally {
            withContext(NonCancellable + Dispatchers.IO) { file.parent?.let(::deleteAll) }
        }
    }

    override suspend fun share(
        url: String,
        name: String,
    ) {
        withContext(Dispatchers.IO) { deleteAll(sharesFolder) }
        val file = download(url) { type -> newFileIn(sharesFolder, sharedName(name, type)) }
        withContext(Dispatchers.Main) {
            showOverApp(UIActivityViewController(activityItems = listOf(file.url), applicationActivities = null))
        }
    }

    override suspend fun open(
        url: String,
        name: String,
        mediaType: String,
    ): Boolean {
        deleteOpened()
        val file =
            try {
                download(url) { type -> newFileIn(openedFolder, openableName(sharedName(name, type), mediaType)) }
            } catch (exception: Exception) {
                withContext(NonCancellable) { deleteOpened() }
                throw exception
            }
        val shown = withContext(Dispatchers.Main) { showPreview(file) }
        if (!shown) deleteOpened()
        return shown
    }

    /** Closes the preview too: the member lost sight of what it shows. */
    override suspend fun deleteOpened() {
        withContext(Dispatchers.Main) {
            preview?.let { closeSheet(it.controller) }
            preview = null
        }
        withContext(Dispatchers.IO) { deleteAll(openedFolder) }
    }

    override suspend fun clear() {
        withContext(Dispatchers.IO) {
            deleteAll(savesFolder)
            deleteAll(sharesFolder)
        }
        deleteOpened()
    }

    private fun showPreview(file: Path): Boolean {
        if (!QLPreviewController.canPreviewItem(PreviewedFile(file.url))) return false
        val opened =
            FilePreview(PreviewedFile(file.url)) { closed ->
                if (preview === closed) preview = null
                scope.launch(Dispatchers.IO) { file.parent?.let(::deleteAll) }
            }
        if (!showOverApp(opened.controller)) return false
        preview = opened
        return true
    }

    /** Streams the answer to a GET of [url] into the file [target] names for its content type. */
    private suspend fun download(
        url: String,
        target: (ContentType?) -> Path,
    ): Path =
        withContext(Dispatchers.IO) {
            httpClient.prepareGet(url).execute { response ->
                val file = target(runCatching { response.contentType() }.getOrNull())
                SystemFileSystem.sink(file).use { response.bodyAsChannel().readTo(it) }
                file
            }
        }
}

/**
 * [name] with the extension of [mediaType] when it has none that iOS knows: the preview and the Files app go by the
 * extension alone, and a PDF may have been uploaded as "Contract".
 */
private fun openableName(
    name: String,
    mediaType: String,
): String {
    val known = UTType.typeWithFilenameExtension(name.substringAfterLast('.', ""))?.isDynamic() == false
    val extension = UTType.typeWithMIMEType(mediaType.substringBefore(';').trim())?.preferredFilenameExtension
    return if (known || extension == null) name else "$name.$extension"
}

/** The system's preview of [file]; [onClosed] hears when the member closed it. */
private class FilePreview(
    private val file: PreviewedFile,
    private val onClosed: (FilePreview) -> Unit,
) : NSObject(),
    QLPreviewControllerDataSourceProtocol,
    QLPreviewControllerDelegateProtocol {
    val controller = QLPreviewController()

    init {
        controller.dataSource = this
        controller.delegate = this
    }

    override fun numberOfPreviewItemsInPreviewController(controller: QLPreviewController): Long = 1

    override fun previewController(
        controller: QLPreviewController,
        previewItemAtIndex: Long,
    ): QLPreviewItemProtocol = file

    override fun previewControllerDidDismiss(controller: QLPreviewController) = onClosed(this)
}

private class PreviewedFile(
    private val url: NSURL,
) : NSObject(),
    QLPreviewItemProtocol {
    override fun previewItemURL(): NSURL = url
}
