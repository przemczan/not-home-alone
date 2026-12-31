package com.nothomealone.ui.components

import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.graphicsLayer
import com.composeunstyled.DialogProperties
import com.composeunstyled.UnstyledDialog
import com.nothomealone.applock.HideWindowUnderAppLock
import kotlinx.coroutines.flow.dropWhile
import kotlinx.coroutines.flow.first

/**
 * A [panel] in a dock of its own over the whole window, for a form that opens on another module's screen, such as
 * "Send to chat" on a task: it looks the same over a screen and over another panel. The [panel] needs a row of its own.
 *
 * It rises from the bottom as it is composed, and sinks once it isn't [open]; [onGone] follows when it is off the
 * screen, for the caller to stop composing it. It closes as any panel does, by asking [DockPanel.onClose].
 */
@Composable
fun PanelOverScreen(
    panel: DockPanel,
    open: Boolean,
    onGone: () -> Unit,
) {
    val state = remember { DockState() }
    val focus = remember { FocusRequester() }
    val latestOnGone by rememberUpdatedState(onGone)
    // Closed for the first frame: a panel there from the start wouldn't rise.
    var composed by remember { mutableStateOf(false) }
    LaunchedEffect(state) {
        // So the Back and Escape keys reach the window.
        focus.requestFocus()
        composed = true
        snapshotFlow { state.panelShown }.dropWhile { shown -> !shown }.first { shown -> !shown }
        latestOnGone()
    }
    UnstyledDialog(
        visible = true,
        onDismissRequest = { state.back() },
        // The scrim takes the taps outside.
        properties = DialogProperties(dismissOnBackPress = true, dismissOnClickOutside = false),
        overlay = {},
    ) {
        HideWindowUnderAppLock()
        Box(modifier = Modifier.fillMaxSize().focusRequester(focus).focusable()) {
            Scrim(state)
            Box(
                modifier =
                    Modifier
                        .align(Alignment.BottomCenter)
                        .belowStatusBar()
                        // The panel rises out of the row, and the row from under the screen's edge.
                        .graphicsLayer { translationY = (1f - state.openShare) * state.dockHeight },
            ) {
                Dock(state = state, panel = panel.takeIf { composed && open }, row = { RowWithCross(panel) })
            }
        }
    }
}

/** The [panel]'s row while the panel sinks: it keeps the cross, which has nothing left to close, so nothing in it moves. */
@Composable
private fun RowWithCross(panel: DockPanel) {
    CompositionLocalProvider(LocalDockClose provides (LocalDockClose.current ?: {})) { panel.row?.invoke() }
}
