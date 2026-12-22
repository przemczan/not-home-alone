package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/**
 * A main screen not yet moved to the new design, over a dock with only the [tabs] and the [panel] More opens.
 * The [content] ends above the dock, as it did above the old bottom bar, and is clear of the navigation bar. While
 * the keyboard is open the dock is away and the content has the whole height. A moved screen gives the tabs to
 * the [Dock] of its [ScreenLayout] instead.
 */
@Composable
fun DockTabsFrame(
    tabs: List<DockTab>,
    modifier: Modifier = Modifier,
    panel: DockPanel? = null,
    content: @Composable () -> Unit,
) {
    val state = remember { DockState() }
    val dockAway = keyboardOpen()
    val covered = state.panelShown && !dockAway
    Layout(
        contents =
            listOf(
                {
                    val insets = if (dockAway) WindowInsets(0) else WindowInsets.navigationBars.only(WindowInsetsSides.Bottom)
                    Box(
                        modifier =
                            Modifier
                                .fillMaxSize()
                                .then(if (covered) Modifier.clearAndSetSemantics {} else Modifier)
                                .consumeWindowInsets(insets),
                    ) { content() }
                },
                { if (covered) Scrim(state) },
                {
                    if (!dockAway) {
                        Box(modifier = Modifier.windowInsetsPadding(WindowInsets.statusBars).padding(top = NhaSpacing.space2)) {
                            Dock(state = state, panel = panel, tabs = tabs, row = null)
                        }
                    }
                },
            ),
        modifier = modifier.fillMaxSize().background(NhaTheme.colors.background),
    ) { (screen, scrim, dock), constraints ->
        // The dock first: the screen gets the height it leaves, in the same frame.
        val loose = constraints.copy(minWidth = 0, minHeight = 0)
        val dockPlaceable = dock.firstOrNull()?.measure(loose)
        val taken = if (dockPlaceable == null) 0 else state.dockHeight
        val height = (constraints.maxHeight - taken).coerceAtLeast(0)
        val screenPlaceable = screen.first().measure(constraints.copy(minHeight = height, maxHeight = height))
        val scrimPlaceable = scrim.firstOrNull()?.measure(constraints)
        layout(constraints.maxWidth, constraints.maxHeight) {
            screenPlaceable.place(0, 0)
            scrimPlaceable?.place(0, 0)
            dockPlaceable?.let { it.place(0, constraints.maxHeight - it.height) }
        }
    }
}

@Composable
private fun keyboardOpen(): Boolean {
    val density = LocalDensity.current
    val ime = WindowInsets.ime
    val open by remember(ime, density) { derivedStateOf { ime.getBottom(density) > 0 } }
    return open
}
