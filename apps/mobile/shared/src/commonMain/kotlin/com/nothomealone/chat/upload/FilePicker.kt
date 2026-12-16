package com.nothomealone.chat.upload

import androidx.compose.runtime.Composable

/**
 * Where the attach sheet's files come from (design 7.4): the system camera app, Android's photo picker
 * and the system file picker, so the app asks for neither the camera nor the storage permission. What the
 * member took or picked goes to [rememberFilePicker]'s `onPicked`; backing out calls nothing.
 */
interface FilePicker {
    /** The camera app, for a photo or a video. Answers false when the phone has no camera app. */
    fun camera(): Boolean

    /** The photo picker, up to [max] photos and videos. */
    fun photosAndVideos(max: Int)

    /** The system file picker, any kind of file, several at once. */
    fun files()
}

@Composable
expect fun rememberFilePicker(onPicked: (List<PickedFile>) -> Unit): FilePicker
