package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.platform.plainTextClipEntry
import com.nothomealone.platform.systemConfirmsCopy
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_copy
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/**
 * A shell command to copy, as the web's CopyField: the [command] in monospace, selectable, with a Copy button
 * that puts it on the clipboard. Once copied the button turns into a tick named [copiedLabel], unless the
 * system confirms the copy itself (Android 13 and later). If copying fails, [copyFailedText] says to copy it by
 * hand. The phone never runs these: they are for the admin to paste on the server.
 */
@Composable
fun CommandField(
    command: String,
    copyLabel: String,
    copiedLabel: String,
    copyFailedText: String,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val clipboard = LocalClipboard.current
    val scope = rememberCoroutineScope()
    var copied by remember(command) { mutableStateOf(false) }
    var copyFailed by remember(command) { mutableStateOf(false) }
    val shape = RoundedCornerShape(NhaRadius.md)
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
            modifier =
                Modifier
                    .fillMaxWidth()
                    .background(colors.muted, shape)
                    .border(NhaBorderWidth.borderWidth, colors.border, shape)
                    .padding(start = NhaSpacing.space3, end = NhaSpacing.space1),
        ) {
            SelectionContainer(modifier = Modifier.weight(1f).padding(vertical = NhaSpacing.space2)) {
                Text(text = command, style = NhaTheme.typography.mono, color = colors.foreground)
            }
            val showCopied = copied && !systemConfirmsCopy
            IconButton(
                icon = if (showCopied) Res.drawable.ic_check else Res.drawable.ic_copy,
                contentDescription = if (showCopied) copiedLabel else copyLabel,
                onClick = {
                    scope.launch {
                        try {
                            clipboard.setClipEntry(plainTextClipEntry(command))
                            copied = true
                            copyFailed = false
                        } catch (cancelled: CancellationException) {
                            throw cancelled
                        } catch (_: Exception) {
                            copyFailed = true
                        }
                    }
                },
                modifier = Modifier.testTag("command-copy"),
            )
        }
        if (copyFailed) {
            Text(text = copyFailedText, style = NhaTheme.typography.bodySm, color = colors.destructiveText)
        }
    }
}
