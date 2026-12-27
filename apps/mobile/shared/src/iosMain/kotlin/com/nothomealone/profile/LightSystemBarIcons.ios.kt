package com.nothomealone.profile

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import com.nothomealone.platform.currentAppViewController

@Composable
internal actual fun LightSystemBarIcons() {
    val app = currentAppViewController() ?: return
    DisposableEffect(app) {
        val wasLight = app.lightStatusBar
        app.lightStatusBar = true
        onDispose { app.lightStatusBar = wasLight }
    }
}
