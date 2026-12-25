package com.nothomealone.profile.image

import androidx.compose.runtime.Composable
import com.nothomealone.files.CameraAnswer

/**
 * Where a new photo comes from: the phone's camera app or its photo picker, so the app asks
 * for neither the camera nor storage permission. A photo the member took or picked goes to [onPicked];
 * backing out of the camera or the picker calls nothing.
 */
interface PhotoSource {
    fun takePhoto(): CameraAnswer

    fun chooseFromGallery()
}

@Composable
expect fun rememberPhotoSource(onPicked: (PickedPhoto) -> Unit): PhotoSource
