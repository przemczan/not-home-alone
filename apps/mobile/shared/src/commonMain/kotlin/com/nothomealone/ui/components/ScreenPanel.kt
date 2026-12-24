package com.nothomealone.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.key

/**
 * Builds a screen's panel in a group of its own. Which composables run depends on what is open, and without the group
 * that moves the [Dock] composed after them, which then starts over and lets go of the field being typed in.
 */
@Composable
fun screenPanel(build: @Composable () -> DockPanel?): DockPanel? = key(SCREEN_PANEL) { build() }

private const val SCREEN_PANEL = "screen-panel"
