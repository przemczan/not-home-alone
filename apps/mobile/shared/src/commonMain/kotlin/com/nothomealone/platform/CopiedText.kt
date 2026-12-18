package com.nothomealone.platform

import androidx.compose.ui.platform.ClipEntry

/** A clipboard entry of [text] as plain text, for `LocalClipboard`. */
internal expect fun plainTextClipEntry(text: String): ClipEntry

/**
 * A clipboard entry of [text] marked sensitive, such as a setup key or recovery codes: Android hides it
 * from the clipboard's preview and from keyboards' suggestions.
 */
internal expect fun sensitivePlainTextClipEntry(text: String): ClipEntry

/**
 * Whether the system confirms a copy itself, as Android 13 and later do with their own overlay; else the
 * screen says "Copied" in a snackbar.
 */
internal expect val systemConfirmsCopy: Boolean
