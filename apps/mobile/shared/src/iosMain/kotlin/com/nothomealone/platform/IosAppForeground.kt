package com.nothomealone.platform

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import platform.Foundation.NSNotificationCenter
import platform.Foundation.NSOperationQueue
import platform.UIKit.UISceneDidEnterBackgroundNotification
import platform.UIKit.UISceneWillEnterForegroundNotification

/**
 * Follows the app between the foreground and the background, for its whole life. Being covered, as by the sign-in
 * sheet or Control Centre, is still the foreground. It starts in the background, with no window yet, as iOS also
 * starts the app without showing it (docs/mobile-app/decisions/0038). Made on the main thread, before the first window.
 */
internal class IosAppForeground : AppForeground {
    private val current = MutableStateFlow(false)
    override val inForeground: StateFlow<Boolean> = current.asStateFlow()

    init {
        follow(UISceneWillEnterForegroundNotification, inForeground = true)
        follow(UISceneDidEnterBackgroundNotification, inForeground = false)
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
