package com.nothomealone.settings

import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.Clipboard
import androidx.compose.ui.platform.NativeClipboard
import java.awt.datatransfer.DataFlavor
import java.awt.datatransfer.StringSelection

/** The clipboard, which keeps each text copied. */
@OptIn(ExperimentalComposeUiApi::class)
class RecordingClipboard : Clipboard {
    val copied = mutableListOf<String>()

    override suspend fun getClipEntry(): ClipEntry? = null

    override suspend fun setClipEntry(clipEntry: ClipEntry?) {
        val selection = clipEntry?.nativeClipEntry as StringSelection
        copied += selection.getTransferData(DataFlavor.stringFlavor) as String
    }

    @Suppress("OVERRIDE_DEPRECATION")
    override val nativeClipboard: NativeClipboard get() = error("The tests have no system clipboard")
}
