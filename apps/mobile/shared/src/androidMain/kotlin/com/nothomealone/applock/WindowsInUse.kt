package com.nothomealone.applock

import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.inspector.WindowInspector
import com.nothomealone.platform.ShownActivity
import kotlin.time.Duration.Companion.milliseconds

/**
 * Tells the [appLock] whether the app is in use: one of its windows has the focus. The recent apps opened from the app show
 * it live with its activity still resumed, and only the focus says so (docs/mobile-app/decisions/0043). In a split screen
 * the app beside may have it. Main thread only.
 */
class WindowsInUse(
    private val appLock: AppLock,
    private val shownActivity: ShownActivity,
) {
    private val handler = Handler(Looper.getMainLooper())
    private val look = Runnable { appLock.setInUse(aWindowHasFocus() || shownActivity.current?.isInMultiWindowMode == true) }

    /** Follows the focus of the window [root] is the root view of, for as long as that window is there. */
    fun follow(root: View) {
        root.viewTreeObserver.addOnWindowFocusChangeListener { hasFocus ->
            handler.removeCallbacks(look)
            if (hasFocus) look.run() else handler.postDelayed(look, FOCUS_MOVES_WITHIN.inWholeMilliseconds)
        }
    }

    /** Before Android 10 no window can be asked for, nor do the recent apps show the app live. */
    private fun aWindowHasFocus(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || WindowInspector.getGlobalWindowViews().any { it.hasWindowFocus() }

    private companion object {
        /** From one window of the app to another, as when a panel opens; without the wait the screens would blink. */
        val FOCUS_MOVES_WITHIN = 150.milliseconds
    }
}
