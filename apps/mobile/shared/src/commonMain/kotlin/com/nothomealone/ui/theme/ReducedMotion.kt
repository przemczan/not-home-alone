package com.nothomealone.ui.theme

import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf

/**
 * Whether the system asks for reduced motion (on Android, Remove animations). [NhaTheme] provides
 * it; motion that is only decoration, such as an indeterminate progress bar's sweep, stays still while it is on.
 * Read it with [NhaTheme.reducedMotion]; tests provide it inside [NhaTheme] to check both.
 */
val LocalReducedMotion = compositionLocalOf { false }

/** The system's reduced-motion setting, read where the app runs. */
@Composable
internal expect fun systemReducedMotion(): Boolean
