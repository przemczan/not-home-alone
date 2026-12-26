package com.nothomealone.files.upload

import androidx.compose.runtime.Composable
import com.nothomealone.files.CameraAnswer

/**
 * Where the files a member adds come from: the system's camera, photo picker and file picker. They run
 * outside the app, so it needs no permission, except for the camera on iOS. What the member took or picked goes to
 * [rememberFilePicker]'s `onPicked`; backing out calls nothing.
 */
interface FilePicker {
    /** The camera, for a photo, or a video where [FileKinds] has them. */
    fun camera(): CameraAnswer

    /** The photo picker, up to [max] at once: photos, and videos where [FileKinds] has them. */
    fun gallery(max: Int)

    /** The system file picker, of the [FileKinds]' types, several at once. */
    fun files()
}

/** What a member may add. */
enum class FileKinds {
    /** Any file, as chat takes. */
    Any,

    /** Photos and PDFs, as a document takes: no video, and no other type is offered. */
    PhotosAndPdfs,
}

@Composable
expect fun rememberFilePicker(
    kinds: FileKinds,
    onPicked: (List<PickedFile>) -> Unit,
): FilePicker
