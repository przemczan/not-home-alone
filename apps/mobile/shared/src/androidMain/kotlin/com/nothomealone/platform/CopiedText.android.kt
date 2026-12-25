package com.nothomealone.platform

import android.content.ClipData
import android.content.ClipDescription
import android.os.Build
import android.os.PersistableBundle
import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.Clipboard

// Neither entry has a label: the system shows it beside the text, and where a sensitive text is hidden.
internal actual fun plainTextClipEntry(text: String): ClipEntry = ClipEntry(ClipData.newPlainText("", text))

internal actual suspend fun Clipboard.setSensitiveText(text: String) {
    val clip = ClipData.newPlainText("", text)
    clip.description.extras =
        PersistableBundle().apply {
            // Android 13 named the extra; keyboards and clipboard managers read the same key before it.
            val key = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) ClipDescription.EXTRA_IS_SENSITIVE else IS_SENSITIVE
            putBoolean(key, true)
        }
    setClipEntry(ClipEntry(clip))
}

private const val IS_SENSITIVE = "android.content.extra.IS_SENSITIVE"

internal actual val systemConfirmsCopy: Boolean get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
