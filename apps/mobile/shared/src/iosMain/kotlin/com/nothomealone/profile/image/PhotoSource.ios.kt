package com.nothomealone.profile.image

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import com.nothomealone.applock.AppTrips
import com.nothomealone.files.CameraAnswer
import com.nothomealone.files.upload.copyOf
import com.nothomealone.files.upload.openCamera
import com.nothomealone.files.upload.pickFromPhotos
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import org.koin.compose.koinInject

@Composable
actual fun rememberPhotoSource(onPicked: (PickedPhoto) -> Unit): PhotoSource {
    val currentOnPicked by rememberUpdatedState(onPicked)
    val scope = rememberCoroutineScope()
    val trips = koinInject<AppTrips>()
    return remember(scope, trips) { IosPhotoSource(scope, trips) { currentOnPicked(it) } }
}

/** The system's camera and photo picker, open for as long as [scope] lives. */
private class IosPhotoSource(
    private val scope: CoroutineScope,
    private val trips: AppTrips,
    private val onPicked: (PickedPhoto) -> Unit,
) : PhotoSource {
    override fun takePhoto(): CameraAnswer =
        scope.openCamera(withVideo = false, trips) { onPicked(PickedPhoto(it.toString(), isCapture = true)) }

    override fun chooseFromGallery() {
        scope.launch {
            val photo = pickFromPhotos(max = 1, withVideos = false).firstOrNull() ?: return@launch
            onPicked(PickedPhoto(copyOf(photo).toString(), isCapture = false))
        }
    }
}
