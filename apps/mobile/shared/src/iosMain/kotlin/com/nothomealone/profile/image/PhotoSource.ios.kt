package com.nothomealone.profile.image

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import com.nothomealone.files.CameraAnswer
import com.nothomealone.files.upload.copyOf
import com.nothomealone.files.upload.openCamera
import com.nothomealone.files.upload.pickFromPhotos
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

@Composable
actual fun rememberPhotoSource(onPicked: (PickedPhoto) -> Unit): PhotoSource {
    val currentOnPicked by rememberUpdatedState(onPicked)
    val scope = rememberCoroutineScope()
    return remember(scope) { IosPhotoSource(scope) { currentOnPicked(it) } }
}

/** The system's camera and photo picker, open for as long as [scope] lives. */
private class IosPhotoSource(
    private val scope: CoroutineScope,
    private val onPicked: (PickedPhoto) -> Unit,
) : PhotoSource {
    override fun takePhoto(): CameraAnswer = scope.openCamera(withVideo = false) { onPicked(PickedPhoto(it.toString(), isCapture = true)) }

    override fun chooseFromGallery() {
        scope.launch {
            val photo = pickFromPhotos(max = 1, withVideos = false).firstOrNull() ?: return@launch
            onPicked(PickedPhoto(copyOf(photo).toString(), isCapture = false))
        }
    }
}
