package com.nothomealone.profile.image

import androidx.compose.runtime.Composable

@Composable
actual fun rememberPhotoSource(onPicked: (PickedPhoto) -> Unit): PhotoSource = NoPhotoSource

/** A stand-in that opens nothing, until "Files, photos, camera and sharing on iOS" (docs/mobile-app/decisions/0033). */
private object NoPhotoSource : PhotoSource {
    override fun takePhoto() = Unit

    override fun chooseFromGallery() = Unit
}
