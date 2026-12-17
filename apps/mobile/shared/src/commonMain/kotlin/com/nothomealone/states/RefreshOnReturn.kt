package com.nothomealone.states

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.LifecycleResumeEffect
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/**
 * Loads a screen with no live event again each time the member comes back to it, such as from the
 * browser. The first resume is the screen opening, which loads it already; a failed load leaves what
 * was loaded, which the screen's state shows.
 */
@Composable
internal fun RefreshOnReturn(
    key: Any,
    refresh: suspend () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var resumedBefore by remember(key) { mutableStateOf(false) }
    LifecycleResumeEffect(key) {
        if (resumedBefore) {
            scope.launch {
                try {
                    refresh()
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    // What was loaded stays.
                }
            }
        }
        resumedBefore = true
        onPauseOrDispose {}
    }
}
