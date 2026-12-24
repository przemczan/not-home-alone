package com.nothomealone.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.Clipboard
import androidx.compose.ui.platform.LocalClipboard
import com.nothomealone.platform.plainTextClipEntry
import com.nothomealone.platform.sensitivePlainTextClipEntry
import com.nothomealone.platform.systemConfirmsCopy
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** Puts one text on the clipboard, and says how that went. Made with [rememberCopying]. */
@Stable
class Copying internal constructor(
    private val clipboard: Clipboard,
    private val scope: CoroutineScope,
    private val entry: () -> ClipEntry,
) {
    private var done by mutableStateOf<Boolean?>(null)

    /** It was copied, and Android doesn't say so itself. */
    val saysCopied: Boolean get() = done == true && !systemConfirmsCopy

    val failed: Boolean get() = done == false

    /** Copies it, then does [onCopied], such as closing the panel, unless copying failed. */
    fun copy(onCopied: () -> Unit = {}) {
        scope.launch {
            val copied =
                try {
                    clipboard.setClipEntry(entry())
                    true
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    false
                }
            done = copied
            if (copied) onCopied()
        }
    }
}

/** A [Copying] of [copies]; a [secret] is kept out of the clipboard's preview. */
@Composable
fun rememberCopying(
    copies: String,
    secret: Boolean = false,
): Copying {
    val clipboard = LocalClipboard.current
    val scope = rememberCoroutineScope()
    return remember(copies, secret, clipboard, scope) {
        Copying(clipboard, scope) { if (secret) sensitivePlainTextClipEntry(copies) else plainTextClipEntry(copies) }
    }
}
