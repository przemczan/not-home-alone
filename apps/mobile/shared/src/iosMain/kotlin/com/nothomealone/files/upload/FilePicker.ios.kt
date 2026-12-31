package com.nothomealone.files.upload

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import com.nothomealone.applock.AppTrips
import com.nothomealone.files.CameraAnswer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import org.koin.compose.koinInject
import platform.UniformTypeIdentifiers.UTType
import platform.UniformTypeIdentifiers.UTTypeData
import platform.UniformTypeIdentifiers.UTTypeImage
import platform.UniformTypeIdentifiers.UTTypePDF

@Composable
actual fun rememberFilePicker(
    kinds: FileKinds,
    onPicked: (List<PickedFile>) -> Unit,
): FilePicker {
    val currentOnPicked by rememberUpdatedState(onPicked)
    val scope = rememberCoroutineScope()
    val trips = koinInject<AppTrips>()
    return remember(kinds, scope, trips) {
        IosFilePicker(kinds, scope, trips) { files -> if (files.isNotEmpty()) currentOnPicked(files) }
    }
}

/** The system's camera, photo picker and file picker, open for as long as [scope] lives. */
private class IosFilePicker(
    private val kinds: FileKinds,
    private val scope: CoroutineScope,
    private val trips: AppTrips,
    private val onPicked: (List<PickedFile>) -> Unit,
) : FilePicker {
    private val withVideos = kinds == FileKinds.Any

    override fun camera(): CameraAnswer =
        scope.openCamera(withVideos, trips) { onPicked(listOf(PickedFile(it.toString(), isCapture = true))) }

    override fun gallery(max: Int) {
        scope.launch { onPicked(pickFromPhotos(max, withVideos).map { PickedFile(PickedPhotos.keep(it)) }) }
    }

    override fun files() {
        scope.launch { onPicked(pickFromFiles(kinds.types).map { PickedFile(it.toString()) }) }
    }
}

private val FileKinds.types: List<UTType>
    get() =
        when (this) {
            FileKinds.Any -> listOf(UTTypeData)
            FileKinds.PhotosAndPdfs -> listOf(UTTypeImage, UTTypePDF)
        }
