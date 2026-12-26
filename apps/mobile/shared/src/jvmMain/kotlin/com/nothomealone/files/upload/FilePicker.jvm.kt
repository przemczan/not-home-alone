package com.nothomealone.files.upload

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import com.nothomealone.files.CameraAnswer

/**
 * The tests' stand-in for the camera app and the pickers: whatever is in [next] is what the member "takes"
 * or "picks"; null backs out. [hasCamera] says whether a camera app is there.
 */
object JvmFilePickers {
    @Volatile
    var next: List<PickedFile>? = null

    @Volatile
    var hasCamera: Boolean = true
}

@Composable
actual fun rememberFilePicker(
    kinds: FileKinds,
    onPicked: (List<PickedFile>) -> Unit,
): FilePicker {
    val currentOnPicked by rememberUpdatedState(onPicked)
    return remember {
        object : FilePicker {
            override fun camera(): CameraAnswer {
                if (!JvmFilePickers.hasCamera) return CameraAnswer.None
                pick()
                return CameraAnswer.Opened
            }

            override fun gallery(max: Int) = pick(max)

            override fun files() = pick()

            private fun pick(max: Int = Int.MAX_VALUE) {
                JvmFilePickers.next?.take(max)?.let(currentOnPicked)
            }
        }
    }
}
