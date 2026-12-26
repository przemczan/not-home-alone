package com.nothomealone.files.upload

import com.nothomealone.files.CameraAnswer
import com.nothomealone.platform.SystemSheet
import com.nothomealone.platform.answerOfSheet
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.IO
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.io.files.Path
import platform.AVFoundation.AVAuthorizationStatusDenied
import platform.AVFoundation.AVAuthorizationStatusRestricted
import platform.AVFoundation.AVCaptureDevice
import platform.AVFoundation.AVMediaTypeVideo
import platform.AVFoundation.authorizationStatusForMediaType
import platform.AVFoundation.requestAccessForMediaType
import platform.Foundation.NSDate
import platform.Foundation.NSDateFormatter
import platform.Foundation.NSItemProvider
import platform.Foundation.NSLocale
import platform.Foundation.NSURL
import platform.Foundation.writeToURL
import platform.PhotosUI.PHPickerConfiguration
import platform.PhotosUI.PHPickerConfigurationAssetRepresentationModeCurrent
import platform.PhotosUI.PHPickerConfigurationSelectionOrdered
import platform.PhotosUI.PHPickerFilter
import platform.PhotosUI.PHPickerResult
import platform.PhotosUI.PHPickerViewController
import platform.PhotosUI.PHPickerViewControllerDelegateProtocol
import platform.UIKit.UIAdaptivePresentationControllerDelegateProtocol
import platform.UIKit.UIDocumentPickerDelegateProtocol
import platform.UIKit.UIDocumentPickerViewController
import platform.UIKit.UIImage
import platform.UIKit.UIImageJPEGRepresentation
import platform.UIKit.UIImagePickerController
import platform.UIKit.UIImagePickerControllerDelegateProtocol
import platform.UIKit.UIImagePickerControllerMediaURL
import platform.UIKit.UIImagePickerControllerOriginalImage
import platform.UIKit.UIImagePickerControllerQualityTypeHigh
import platform.UIKit.UIImagePickerControllerSourceType
import platform.UIKit.UINavigationControllerDelegateProtocol
import platform.UIKit.UIPresentationController
import platform.UIKit.presentationController
import platform.UniformTypeIdentifiers.UTType
import platform.UniformTypeIdentifiers.UTTypeImage
import platform.UniformTypeIdentifiers.UTTypeMovie
import platform.darwin.NSObject
import kotlin.coroutines.resume

// The system's own pickers, which run outside the app: none but the camera needs the member's permission. Each
// answers the paths of the app's copies (PickedCopies), nothing when the member backs out.

/** Up to [max] photos from the photo library, and videos [withVideos], in the order they were picked. */
internal suspend fun pickFromPhotos(
    max: Int,
    withVideos: Boolean,
): List<Path> {
    val picked =
        answerOfSheet(notShown = emptyList()) { answer ->
            val configuration =
                PHPickerConfiguration().apply {
                    // Zero would mean no limit.
                    selectionLimit = max.coerceAtLeast(1).toLong()
                    // Numbers the picked ones, and answers them in that order.
                    selection = PHPickerConfigurationSelectionOrdered
                    // As they are, since the system would convert whole videos before it answers.
                    preferredAssetRepresentationMode = PHPickerConfigurationAssetRepresentationModeCurrent
                    filter =
                        if (withVideos) {
                            PHPickerFilter.anyFilterMatchingSubfilters(listOf(PHPickerFilter.imagesFilter, PHPickerFilter.videosFilter))
                        } else {
                            PHPickerFilter.imagesFilter
                        }
                }
            val delegate = PhotosAnswer(answer)
            val picker = PHPickerViewController(configuration)
            picker.delegate = delegate
            picker.presentationController?.delegate = delegate
            SystemSheet(picker, delegate)
        }
    return coroutineScope { picked.map { async { copyOf(it) } }.awaitAll() }
}

private class PhotosAnswer(
    private val answer: (List<NSItemProvider>) -> Unit,
) : NSObject(),
    PHPickerViewControllerDelegateProtocol,
    UIAdaptivePresentationControllerDelegateProtocol {
    override fun picker(
        picker: PHPickerViewController,
        didFinishPicking: List<*>,
    ) {
        picker.dismissViewControllerAnimated(true, completion = null)
        answer(didFinishPicking.filterIsInstance<PHPickerResult>().map { it.itemProvider })
    }

    // Swiped down, which the picker itself doesn't tell.
    override fun presentationControllerDidDismiss(presentationController: UIPresentationController) = answer(emptyList())
}

/**
 * The app's copy of a picked photo or video. For one that can't be loaded, such as one only in iCloud while offline,
 * the path of no file, so that whoever takes it tells the member it can't be used.
 */
private suspend fun copyOf(item: NSItemProvider): Path {
    // A Live Photo has both; it goes as the photo.
    val type = listOf(UTTypeImage, UTTypeMovie).firstOrNull { item.hasItemConformingToTypeIdentifier(it.identifier) } ?: UTTypeImage
    val copy =
        suspendCancellableCoroutine { continuation ->
            val loading =
                item.loadFileRepresentationForTypeIdentifier(type.identifier) { file, _ ->
                    // The file is gone once this returns.
                    val copy = file?.let { PickedCopies.take(it, nameOf(item, it)) }
                    if (continuation.isActive) continuation.resume(copy) else copy?.let(PickedCopies::delete)
                }
            continuation.invokeOnCancellation { loading.cancel() }
        }
    return copy?.let { withContext(Dispatchers.IO) { withoutHeic(it) } } ?: PickedCopies.newFile("photo")
}

/** The name the photo has in the library, which comes without its extension. */
private fun nameOf(
    item: NSItemProvider,
    file: NSURL,
): String {
    val fileName = file.lastPathComponent ?: "photo"
    val name = item.suggestedName ?: return fileName
    val extension = file.pathExtension.orEmpty()
    return if (extension.isEmpty() || name.endsWith(".$extension", ignoreCase = true)) name else "$name.$extension"
}

/** Files of [types] from the Files app, several at once. */
internal suspend fun pickFromFiles(types: List<UTType>): List<Path> {
    val picked =
        answerOfSheet(notShown = emptyList()) { answer ->
            val delegate = DocumentsAnswer(answer)
            val picker = UIDocumentPickerViewController(forOpeningContentTypes = types, asCopy = true)
            picker.allowsMultipleSelection = true
            picker.delegate = delegate
            SystemSheet(picker, delegate)
        }
    return withContext(Dispatchers.IO) {
        picked.map { file ->
            val name = file.lastPathComponent ?: "file"
            PickedCopies.take(file, name) ?: PickedCopies.newFile(name)
        }
    }
}

/** What the member chose in the Files app: the files, or where to save; empty when they closed it. */
internal class DocumentsAnswer(
    private val answer: (List<NSURL>) -> Unit,
) : NSObject(),
    UIDocumentPickerDelegateProtocol {
    override fun documentPicker(
        controller: UIDocumentPickerViewController,
        didPickDocumentsAtURLs: List<*>,
    ) = answer(didPickDocumentsAtURLs.filterIsInstance<NSURL>())

    override fun documentPickerWasCancelled(controller: UIDocumentPickerViewController) = answer(emptyList())
}

/**
 * Opens the camera for a photo, or a video too [withVideo], asking for the member's permission the first time;
 * [onTaken] gets the app's copy.
 */
internal fun CoroutineScope.openCamera(
    withVideo: Boolean,
    onTaken: (Path) -> Unit,
): CameraAnswer {
    val camera = UIImagePickerControllerSourceType.UIImagePickerControllerSourceTypeCamera
    if (!UIImagePickerController.isSourceTypeAvailable(camera)) return CameraAnswer.None
    val access = AVCaptureDevice.authorizationStatusForMediaType(AVMediaTypeVideo)
    if (access == AVAuthorizationStatusDenied || access == AVAuthorizationStatusRestricted) return CameraAnswer.NotAllowed
    launch { if (mayUseCamera()) takeWithCamera(withVideo)?.let(onTaken) }
    return CameraAnswer.Opened
}

/** The member's answer, asked for once; the one they gave after that. */
private suspend fun mayUseCamera(): Boolean =
    suspendCancellableCoroutine { continuation ->
        AVCaptureDevice.requestAccessForMediaType(AVMediaTypeVideo) { allowed -> continuation.resume(allowed) }
    }

private suspend fun takeWithCamera(withVideo: Boolean): Path? {
    val capture =
        answerOfSheet<Capture?>(notShown = null) { answer ->
            val delegate = CameraResult(answer)
            val camera = UIImagePickerController()
            camera.sourceType = UIImagePickerControllerSourceType.UIImagePickerControllerSourceTypeCamera
            camera.mediaTypes = listOfNotNull(UTTypeImage, UTTypeMovie.takeIf { withVideo }).map { it.identifier }
            camera.videoQuality = UIImagePickerControllerQualityTypeHigh
            camera.delegate = delegate
            SystemSheet(camera, delegate)
        } ?: return null
    return withContext(Dispatchers.IO) {
        when (capture) {
            is Capture.Photo -> savedPhoto(capture.image)
            is Capture.Video -> captureName("VID", "mov").let { PickedCopies.take(capture.file, it) ?: PickedCopies.newFile(it) }
        }
    }
}

private sealed interface Capture {
    class Photo(
        val image: UIImage,
    ) : Capture

    class Video(
        val file: NSURL,
    ) : Capture
}

private class CameraResult(
    private val answer: (Capture?) -> Unit,
) : NSObject(),
    UIImagePickerControllerDelegateProtocol,
    UINavigationControllerDelegateProtocol {
    override fun imagePickerController(
        picker: UIImagePickerController,
        didFinishPickingMediaWithInfo: Map<Any?, *>,
    ) {
        picker.dismissViewControllerAnimated(true, completion = null)
        val video = didFinishPickingMediaWithInfo[UIImagePickerControllerMediaURL] as? NSURL
        val photo = didFinishPickingMediaWithInfo[UIImagePickerControllerOriginalImage] as? UIImage
        answer(video?.let(Capture::Video) ?: photo?.let(Capture::Photo))
    }

    override fun imagePickerControllerDidCancel(picker: UIImagePickerController) {
        picker.dismissViewControllerAnimated(true, completion = null)
        answer(null)
    }
}

/** The photo as a JPEG, whose orientation says which way is up; the path of no file when it can't be written. */
private fun savedPhoto(image: UIImage): Path {
    val file = PickedCopies.newFile(captureName("IMG", "jpg"))
    UIImageJPEGRepresentation(image, CAPTURE_QUALITY)?.writeToURL(NSURL.fileURLWithPath(file.toString()), atomically = true)
    return file
}

/** Such as `IMG_20260117_184502.jpg`. */
private fun captureName(
    prefix: String,
    extension: String,
): String {
    val format =
        NSDateFormatter().apply {
            // Else the member's calendar and digits.
            locale = NSLocale(localeIdentifier = "en_US_POSIX")
            dateFormat = "yyyyMMdd_HHmmss"
        }
    return "${prefix}_${format.stringFromDate(NSDate())}.$extension"
}

private const val CAPTURE_QUALITY = 0.9
