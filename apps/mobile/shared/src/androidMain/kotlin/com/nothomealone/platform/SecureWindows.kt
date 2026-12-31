package com.nothomealone.platform

import android.view.Window
import android.view.WindowManager
import java.util.WeakHashMap

/**
 * Who needs FLAG_SECURE on which window. A screen with a secret and the app lock may both need it on the activity's, so it
 * goes only with the last of them, and only if it was set here. Main thread only.
 */
internal object SecureWindows {
    private val owners = WeakHashMap<Window, MutableSet<Any>>()

    fun secure(
        window: Window,
        owner: Any,
    ) {
        val setElsewhere = window !in owners && window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0
        if (setElsewhere) return
        owners.getOrPut(window) { mutableSetOf() } += owner
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }

    fun release(
        window: Window,
        owner: Any,
    ) {
        val left = owners[window] ?: return
        left -= owner
        if (left.isNotEmpty()) return
        owners -= window
        window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }
}
