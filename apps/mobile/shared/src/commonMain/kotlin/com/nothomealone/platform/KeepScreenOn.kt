package com.nothomealone.platform

import androidx.compose.runtime.Composable

/** Keeps the screen on while this is shown, as shopping mode does (design 6.6), and lets it go on leaving. */
@Composable
internal expect fun KeepScreenOn()
