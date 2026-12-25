package com.nothomealone.platform

import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.Clipboard
import java.awt.datatransfer.StringSelection

@OptIn(ExperimentalComposeUiApi::class)
internal actual fun plainTextClipEntry(text: String): ClipEntry = ClipEntry(StringSelection(text))

// The desktop's clipboard has no sensitive mark.
internal actual suspend fun Clipboard.setSensitiveText(text: String) = setClipEntry(plainTextClipEntry(text))

internal actual val systemConfirmsCopy: Boolean = false
