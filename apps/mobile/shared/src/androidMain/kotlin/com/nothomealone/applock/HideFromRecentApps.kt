package com.nothomealone.applock

import android.os.Build
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import com.nothomealone.platform.SecureWindows
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/**
 * Keeps the activity's picture out of the recent apps while the app lock is on, locked or not, and until the setting is
 * read (docs/mobile-app/decisions/0043). Before Android 13 only FLAG_SECURE does that, which blocks screenshots too.
 * MainActivity calls this in onCreate, before it shows anything.
 */
fun ComponentActivity.hideFromRecentAppsWith(appLock: AppLock) {
    // On the main thread at once, so the first value is in place before the first frame.
    lifecycleScope.launch {
        appLock.state
            .map { it.isOn || it.phase == AppLockPhase.Reading }
            .distinctUntilChanged()
            .collect(::hideFromRecentApps)
    }
}

private fun ComponentActivity.hideFromRecentApps(hide: Boolean) {
    when {
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> setRecentsScreenshotEnabled(!hide)
        hide -> SecureWindows.secure(window, APP_LOCK)
        else -> SecureWindows.release(window, APP_LOCK)
    }
}

private const val APP_LOCK = "app-lock"
