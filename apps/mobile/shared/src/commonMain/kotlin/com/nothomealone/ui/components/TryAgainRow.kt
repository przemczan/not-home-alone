package com.nothomealone.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_states_try_again
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/** [DockTryAgainRow], or the same with its own [text], which loads again once at a time. */
@Composable
internal fun TryAgainRow(
    onRefresh: suspend () -> Unit,
    onOptions: (() -> Unit)? = null,
    text: String = stringResource(Res.string.mobile_states_try_again),
) {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    DockTryAgainRow(
        text = text,
        onClick = {
            scope.launch {
                busy = true
                try {
                    onRefresh()
                } finally {
                    busy = false
                }
            }
        },
        onOptions = onOptions,
        busy = busy,
    )
}
