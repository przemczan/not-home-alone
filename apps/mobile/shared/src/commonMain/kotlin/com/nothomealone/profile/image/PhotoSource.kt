package com.nothomealone.profile.image

import androidx.compose.runtime.Composable
import com.nothomealone.files.CameraAnswer

/**
 * Where a new photo comes from: the phone's camera or its photo picker. They run outside the app, so it needs no
 * permission, except for the camera on iOS. A photo the member took or picked goes to [onPicked]; backing out of the
 * camera or the picker calls nothing.
 */
interface PhotoSource {
    fun takePhoto(): CameraAnswer

    fun chooseFromGallery()
}

@Composable
expect fun rememberPhotoSource(onPicked: (PickedPhoto) -> Unit): PhotoSource
