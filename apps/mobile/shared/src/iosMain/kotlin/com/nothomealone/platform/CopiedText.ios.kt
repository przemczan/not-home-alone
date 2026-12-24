package com.nothomealone.platform

import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.ClipEntry

@OptIn(ExperimentalComposeUiApi::class)
internal actual fun plainTextClipEntry(text: String): ClipEntry = ClipEntry.withPlainText(text)

// iOS has no sensitive mark, and shows no preview of what was copied.
internal actual fun sensitivePlainTextClipEntry(text: String): ClipEntry = plainTextClipEntry(text)

internal actual val systemConfirmsCopy: Boolean = false
