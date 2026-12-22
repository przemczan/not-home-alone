package com.nothomealone.shell

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockNextStep
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockState
import com.nothomealone.ui.components.DockTab
import com.nothomealone.ui.components.DockTabsFrame
import com.nothomealone.ui.components.RestingPanel
import com.nothomealone.ui.components.SnackbarHostState

/** What the shell puts in the dock of every main screen: the [tabs], and [more], More's panel while it is open. */
class MainTabs(
    val tabs: List<DockTab>,
    val more: DockPanel?,
)

val LocalMainTabs = compositionLocalOf<MainTabs> { error("A main screen's dock is drawn inside the shell only") }

/**
 * The [Dock] of a main screen: the screen's own [row], [panel], [resting] panel, [nextStep] and [snackbar] over the shell's tabs.
 * More's panel takes the place of the screen's, which closes as More opens.
 */
@Composable
fun MainScreenDock(
    state: DockState,
    modifier: Modifier = Modifier,
    panel: DockPanel? = null,
    resting: RestingPanel? = null,
    nextStep: DockNextStep? = null,
    snackbar: SnackbarHostState? = null,
    row: @Composable () -> Unit,
) {
    val main = LocalMainTabs.current
    val ownPanel by rememberUpdatedState(panel)
    LaunchedEffect(main.more != null) { if (main.more != null) ownPanel?.onClose() }
    Dock(
        state = state,
        modifier = modifier,
        panel = main.more ?: panel,
        resting = resting,
        tabs = main.tabs,
        nextStep = nextStep,
        snackbar = snackbar,
        row = row,
    )
}

/**
 * A main screen not yet moved to the new design, over the shell's tabs. Its module's Task takes this away and
 * gives the screen a [MainScreenDock].
 */
@Composable
fun UnmovedMainScreen(content: @Composable () -> Unit) {
    val main = LocalMainTabs.current
    DockTabsFrame(tabs = main.tabs, panel = main.more, content = content)
}
