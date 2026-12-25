package com.nothomealone.platform

import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.Clipboard

/** A clipboard entry of [text] as plain text, for `LocalClipboard`. */
internal expect fun plainTextClipEntry(text: String): ClipEntry

/**
 * Puts [text] on the clipboard as sensitive, such as a setup key or recovery codes: Android hides it from the
 * clipboard's preview and from keyboards' suggestions, and iOS keeps it on this phone and soon forgets it.
 */
internal expect suspend fun Clipboard.setSensitiveText(text: String)

/**
 * Whether the system confirms a copy itself, as Android 13 and later do with their own overlay; else the
 * screen says "Copied" in a snackbar.
 */
internal expect val systemConfirmsCopy: Boolean
