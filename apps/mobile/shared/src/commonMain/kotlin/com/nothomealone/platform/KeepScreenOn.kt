package com.nothomealone.platform

import androidx.compose.runtime.Composable

/** Keeps the screen on while this is shown, as an update of the server does, and lets it go on leaving. */
@Composable
internal expect fun KeepScreenOn()
