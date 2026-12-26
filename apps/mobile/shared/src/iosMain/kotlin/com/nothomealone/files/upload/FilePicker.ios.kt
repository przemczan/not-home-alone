package com.nothomealone.files.upload

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import com.nothomealone.files.CameraAnswer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.io.files.Path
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
    return remember(kinds, scope) {
        IosFilePicker(kinds, scope) { files -> if (files.isNotEmpty()) currentOnPicked(files) }
    }
}

/** The system's camera, photo picker and file picker, open for as long as [scope] lives. */
private class IosFilePicker(
    private val kinds: FileKinds,
    private val scope: CoroutineScope,
    private val onPicked: (List<PickedFile>) -> Unit,
) : FilePicker {
    private val withVideos = kinds == FileKinds.Any

    override fun camera(): CameraAnswer = scope.openCamera(withVideos) { onPicked(listOf(PickedFile(it.toString(), isCapture = true))) }

    override fun gallery(max: Int) {
        scope.launch { onPicked(pickFromPhotos(max, withVideos).map(::picked)) }
    }

    override fun files() {
        scope.launch { onPicked(pickFromFiles(kinds.types).map(::picked)) }
    }

    private fun picked(copy: Path) = PickedFile(copy.toString())
}

private val FileKinds.types: List<UTType>
    get() =
        when (this) {
            FileKinds.Any -> listOf(UTTypeData)
            FileKinds.PhotosAndPdfs -> listOf(UTTypeImage, UTTypePDF)
        }
