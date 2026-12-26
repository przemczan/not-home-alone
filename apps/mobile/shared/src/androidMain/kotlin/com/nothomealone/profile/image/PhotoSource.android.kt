package com.nothomealone.profile.image

import android.content.ActivityNotFoundException
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.FileProvider
import com.nothomealone.files.CameraAnswer

/**
 * The camera app writes into a file of ours through a FileProvider, and the photo picker (the document
 * picker where a phone has none, as in the F-Droid build) hands back a URI the app may read: no permission.
 */
@Composable
actual fun rememberPhotoSource(onPicked: (PickedPhoto) -> Unit): PhotoSource {
    val context = LocalContext.current
    val currentOnPicked by rememberUpdatedState(onPicked)
    // Kept as text so it outlives the activity being recreated while the camera app is open.
    var pendingCapture by rememberSaveable { mutableStateOf<String?>(null) }

    val camera =
        rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { taken ->
            val location = pendingCapture
            pendingCapture = null
            if (location != null) {
                if (taken) {
                    currentOnPicked(PickedPhoto(location, isCapture = true))
                } else {
                    ProfilePhotoFiles.captureFileOf(context, Uri.parse(location))?.delete()
                }
            }
        }
    val gallery =
        rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
            if (uri != null) currentOnPicked(PickedPhoto(uri.toString(), isCapture = false))
        }

    return remember(camera, gallery, context) {
        object : PhotoSource {
            override fun takePhoto(): CameraAnswer {
                val file = ProfilePhotoFiles.newCaptureFile(context)
                val uri = FileProvider.getUriForFile(context, ProfilePhotoFiles.authority(context), file)
                pendingCapture = uri.toString()
                return try {
                    camera.launch(uri)
                    CameraAnswer.Opened
                } catch (_: ActivityNotFoundException) {
                    pendingCapture = null
                    file.delete()
                    CameraAnswer.None
                }
            }

            override fun chooseFromGallery() {
                gallery.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            }
        }
    }
}
