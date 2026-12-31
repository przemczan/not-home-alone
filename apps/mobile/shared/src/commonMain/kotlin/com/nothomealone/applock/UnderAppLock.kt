package com.nothomealone.applock

import androidx.compose.runtime.Composable

/**
 * Hides the window this is drawn in while the app lock covers the screens (docs/mobile-app/decisions/0043). A panel or a
 * list in a window of its own lies over the app's, and so over the lock; call this in its content. It stays as it was.
 */
@Composable
internal expect fun HideWindowUnderAppLock()
