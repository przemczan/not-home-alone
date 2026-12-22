package com.nothomealone.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import kotlinx.coroutines.launch

/** The dock's "Try again", which loads again once at a time. */
@Composable
internal fun TryAgainRow(
    onRefresh: suspend () -> Unit,
    onOptions: (() -> Unit)? = null,
) {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    DockTryAgainRow(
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
