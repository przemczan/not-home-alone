package com.nothomealone.profile

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import com.nothomealone.ui.theme.blackScreensShown

/** Tells SystemFollowsTheme, which sets the icons: the theme can change while this shows. */
@Composable
internal actual fun LightSystemBarIcons() {
    DisposableEffect(Unit) {
        blackScreensShown.intValue++
        onDispose { blackScreensShown.intValue-- }
    }
}
