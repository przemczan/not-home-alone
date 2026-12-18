package com.nothomealone.platform

import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.ClipEntry
import java.awt.datatransfer.StringSelection

@OptIn(ExperimentalComposeUiApi::class)
internal actual fun plainTextClipEntry(text: String): ClipEntry = ClipEntry(StringSelection(text))

// The desktop's clipboard has no sensitive mark.
internal actual fun sensitivePlainTextClipEntry(text: String): ClipEntry = plainTextClipEntry(text)

internal actual val systemConfirmsCopy: Boolean = false
