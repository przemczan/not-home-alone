package com.nothomealone.platform

import android.app.Activity
import java.lang.ref.WeakReference

/**
 * The app's activity on screen, for what must start from it rather than from the application: the browser,
 * so its tab sits on the app's own task, and the Play build's account picker, which shows over it.
 */
class ShownActivity {
    private var shown: WeakReference<Activity>? = null

    /** MainActivity calls this in onCreate. */
    fun attach(activity: Activity) {
        shown = WeakReference(activity)
    }

    /** The activity, unless it is gone or going. */
    val current: Activity? get() = shown?.get()?.takeUnless { it.isFinishing || it.isDestroyed }
}
