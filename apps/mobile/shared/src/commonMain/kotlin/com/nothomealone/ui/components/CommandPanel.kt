package com.nothomealone.ui.components

import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_copy
import com.nothomealone.resources.mobile_components_command_copied
import com.nothomealone.resources.mobile_components_command_copy
import com.nothomealone.resources.mobile_components_command_copy_failed
import org.jetbrains.compose.resources.stringResource

/**
 * A [command] for the admin to run on the server, in the dock's panel: the [text] says what it does, and the wide button
 * copies it. The phone never runs it. The [details] come before the command, such as the folder's free space.
 */
@Composable
fun commandPanel(
    key: Any,
    title: String,
    text: String,
    command: String,
    onClose: () -> Unit,
    supporting: String? = null,
    details: @Composable ColumnScope.() -> Unit = {},
): DockPanel {
    val copying = rememberCopying(command)
    return DockPanel(key = key, title = title, onClose = onClose, row = { DockCopyCommandRow(copying) }) {
        PanelTitle(title, supporting = supporting)
        details()
        PanelText(text)
        CommandBox(command, copying)
    }
}

/** A [command] to run on the server, on the page or in a panel, whose [DockCopyCommandRow] copies it, and why copying failed. */
@Composable
fun CommandBox(
    command: String,
    copying: Copying,
) {
    CodeBox(command)
    if (copying.failed) PanelError(stringResource(Res.string.mobile_components_command_copy_failed))
}

/** The dock's row that copies the command of a [CommandBox], with what else can be done above it. */
@Composable
fun DockCopyCommandRow(
    copying: Copying,
    choices: List<DockChoice> = emptyList(),
) = DockButtonRow(
    text =
        stringResource(
            if (copying.saysCopied) Res.string.mobile_components_command_copied else Res.string.mobile_components_command_copy,
        ),
    icon = if (copying.saysCopied) Res.drawable.ic_check else Res.drawable.ic_copy,
    onClick = { copying.copy() },
    choices = choices,
    announced = copying.saysCopied,
)
