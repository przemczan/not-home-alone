package com.nothomealone.location.phone

import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_phone_names_and
import com.nothomealone.resources.location_phone_notice_body
import com.nothomealone.resources.location_phone_notice_ok
import com.nothomealone.resources.location_phone_notice_parent_decides
import com.nothomealone.resources.location_phone_notice_title
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogButtons
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/**
 * Opens the one-time notice (design 3.8) over any screen when [notice] says it is due; the shell draws it.
 * Only "OK" closes it: Back and the scrim don't, so the Child reads it.
 */
@Composable
fun LocationNoticeSlot(notice: LocationNotice = koinInject()) {
    val names by notice.parentNames.collectAsStateWithLifecycle(null)
    val scope = rememberCoroutineScope()
    LocationNoticeDialog(names = names, onOk = { scope.launch { notice.shown() } })
}

/** The notice as drawn, shown while [names], the Parents who see the Child, are given. */
@Composable
internal fun LocationNoticeDialog(
    names: List<String>?,
    onOk: () -> Unit,
) {
    // The dialog keeps its words while it fades out.
    var drawn by remember { mutableStateOf(names) }
    names?.let { drawn = it }
    val shown = drawn ?: return
    val listed = joinNames(shown) { rest, last -> stringResource(Res.string.location_phone_names_and, rest, last) }
    Dialog(visible = names != null, title = stringResource(Res.string.location_phone_notice_title), onDismissRequest = null) {
        Text(
            text = stringResource(Res.string.location_phone_notice_body, listed),
            style = NhaTheme.typography.body,
            color = NhaTheme.colors.mutedForeground,
            modifier = Modifier.padding(bottom = NhaSpacing.space3),
        )
        Text(
            text = stringResource(Res.string.location_phone_notice_parent_decides),
            style = NhaTheme.typography.body,
            color = NhaTheme.colors.mutedForeground,
            modifier = Modifier.padding(bottom = NhaSpacing.space5),
        )
        DialogButtons {
            Button(text = stringResource(Res.string.location_phone_notice_ok), onClick = onOk)
        }
    }
}
