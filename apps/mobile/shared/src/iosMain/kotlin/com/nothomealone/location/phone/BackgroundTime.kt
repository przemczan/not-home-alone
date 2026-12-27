package com.nothomealone.location.phone

import com.nothomealone.di.AppScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import platform.UIKit.UIApplication
import platform.UIKit.UIBackgroundTaskIdentifier
import platform.UIKit.UIBackgroundTaskInvalid
import kotlin.time.Duration.Companion.seconds

/**
 * Time to finish something in the background. iOS suspends the app moments after it woke it, or after location updates
 * stop, which is sooner than a position is taken and sent.
 */
internal class BackgroundTime(
    private val scope: AppScope,
) {
    /** Asks iOS to let the app run on for a while; each call counts from its own moment. Nothing changes on screen. */
    fun ask() {
        scope.launch(Dispatchers.Main) {
            val task = BackgroundTask()
            task.begin()
            delay(LONG_ENOUGH)
            task.end()
        }
    }

    private companion object {
        /** To take a position and send it. iOS itself gives about 30 seconds. */
        val LONG_ENOUGH = 20.seconds
    }
}

/** Main thread only, where iOS calls the expiry too. */
private class BackgroundTask {
    private var id: UIBackgroundTaskIdentifier = UIBackgroundTaskInvalid

    fun begin() {
        id = UIApplication.sharedApplication.beginBackgroundTaskWithName("Sharing location") { end() }
    }

    fun end() {
        // iOS ends an app that keeps a task past its expiry.
        if (id == UIBackgroundTaskInvalid) return
        UIApplication.sharedApplication.endBackgroundTask(id)
        id = UIBackgroundTaskInvalid
    }
}
