package com.nothomealone.files.upload

import androidx.compose.runtime.Composable

@Composable
actual fun rememberFilePicker(
    kinds: FileKinds,
    onPicked: (List<PickedFile>) -> Unit,
): FilePicker = NoFilePicker

/** A stand-in that opens nothing, until "Files, photos, camera and sharing on iOS" (docs/mobile-app/decisions/0033). */
private object NoFilePicker : FilePicker {
    override fun camera(): Boolean = false

    override fun gallery(max: Int) = Unit

    override fun files() = Unit
}
