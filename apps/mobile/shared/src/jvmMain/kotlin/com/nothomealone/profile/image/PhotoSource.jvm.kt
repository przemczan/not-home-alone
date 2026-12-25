package com.nothomealone.profile.image

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import com.nothomealone.files.CameraAnswer

/** The tests' stand-in for the camera and the picker: whatever is in [next] is what the member "picks". */
object JvmPhotoSources {
    @Volatile
    var next: PickedPhoto? = null
}

@Composable
actual fun rememberPhotoSource(onPicked: (PickedPhoto) -> Unit): PhotoSource {
    val currentOnPicked by rememberUpdatedState(onPicked)
    return remember {
        object : PhotoSource {
            override fun takePhoto(): CameraAnswer {
                pick()
                return CameraAnswer.Opened
            }

            override fun chooseFromGallery() = pick()

            private fun pick() {
                JvmPhotoSources.next?.let(currentOnPicked)
            }
        }
    }
}
