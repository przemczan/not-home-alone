package com.nothomealone.platform

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import platform.Foundation.NSNotificationCenter
import platform.Foundation.NSOperationQueue
import platform.UIKit.UIApplicationDidEnterBackgroundNotification
import platform.UIKit.UIApplicationWillEnterForegroundNotification

/**
 * Follows the app between the foreground and the background, for its whole life. Being covered, as by the sign-in
 * sheet or Control Centre, is still the foreground. It starts there: iOS starts the app only to show it.
 */
internal class IosAppForeground : AppForeground {
    private val current = MutableStateFlow(true)
    override val inForeground: StateFlow<Boolean> = current.asStateFlow()

    init {
        follow(UIApplicationWillEnterForegroundNotification, inForeground = true)
        follow(UIApplicationDidEnterBackgroundNotification, inForeground = false)
    }

    private fun follow(
        notification: String?,
        inForeground: Boolean,
    ) {
        NSNotificationCenter.defaultCenter.addObserverForName(notification, `object` = null, queue = NSOperationQueue.mainQueue) {
            current.value = inForeground
        }
    }
}
