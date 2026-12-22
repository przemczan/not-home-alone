package com.nothomealone.chat.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.platform.LocalClipboard
import com.nothomealone.platform.plainTextClipEntry
import com.nothomealone.platform.systemConfirmsCopy
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_messages_copied
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString

/** Puts a message's text on the clipboard, saying so on [snackbar]. */
@Composable
internal fun rememberCopyText(snackbar: SnackbarHostState): (String) -> Unit {
    val clipboard = LocalClipboard.current
    val scope = rememberCoroutineScope()
    return { text ->
        scope.launch {
            clipboard.setClipEntry(plainTextClipEntry(text))
            // Android 13 and later confirm a copy themselves.
            if (!systemConfirmsCopy) snackbar.show(getString(Res.string.chat_messages_copied))
        }
    }
}
