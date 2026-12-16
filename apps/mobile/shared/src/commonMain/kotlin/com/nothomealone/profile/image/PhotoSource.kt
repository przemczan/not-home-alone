package com.nothomealone.profile.image

import androidx.compose.runtime.Composable

/**
 * Where a new photo comes from (design 4.2): the phone's camera app or its photo picker, so the app asks
 * for neither the camera nor storage permission. A photo the member took or picked goes to [onPicked];
 * backing out of the camera or the picker calls nothing.
 */
interface PhotoSource {
    fun takePhoto()

    fun chooseFromGallery()
}

@Composable
expect fun rememberPhotoSource(onPicked: (PickedPhoto) -> Unit): PhotoSource
