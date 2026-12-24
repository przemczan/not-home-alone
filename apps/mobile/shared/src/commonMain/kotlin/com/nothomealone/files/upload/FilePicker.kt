package com.nothomealone.files.upload

import androidx.compose.runtime.Composable

/**
 * Where the files a member adds come from: the system camera app, Android's photo picker
 * and the system file picker, so the app asks for neither the camera nor the storage permission. What the
 * member took or picked goes to [rememberFilePicker]'s `onPicked`; backing out calls nothing.
 */
interface FilePicker {
    /** The camera app, for a photo, or a video where [FileKinds] has them. Answers false when the phone has no camera app. */
    fun camera(): Boolean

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
