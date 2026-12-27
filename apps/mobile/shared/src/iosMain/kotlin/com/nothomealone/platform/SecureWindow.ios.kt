package com.nothomealone.platform

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import kotlinx.cinterop.ExperimentalForeignApi
import platform.Foundation.NSNotificationCenter
import platform.Foundation.NSOperationQueue
import platform.UIKit.UIApplicationDidBecomeActiveNotification
import platform.UIKit.UIApplicationWillResignActiveNotification
import platform.UIKit.UIColor
import platform.UIKit.UIView
import platform.UIKit.UIViewAutoresizingFlexibleHeight
import platform.UIKit.UIViewAutoresizingFlexibleWidth
import platform.UIKit.systemBackgroundColor

/**
 * Covers the whole window while the app isn't in use, as iOS pictures it for the app switcher then. iOS lets no app
 * refuse a screenshot or a recording, so those still show it.
 */
@Composable
internal actual fun SecureWindow() {
    DisposableEffect(Unit) {
        val cover = WindowCover()
        val center = NSNotificationCenter.defaultCenter
        val main = NSOperationQueue.mainQueue
        val observers =
            listOf(
                center.addObserverForName(UIApplicationWillResignActiveNotification, `object` = null, queue = main) { cover.show() },
                center.addObserverForName(UIApplicationDidBecomeActiveNotification, `object` = null, queue = main) { cover.hide() },
            )
        onDispose {
            observers.forEach(center::removeObserver)
            cover.hide()
        }
    }
}

@OptIn(ExperimentalForeignApi::class)
private class WindowCover {
    private var view: UIView? = null

    fun show() {
        val window = shownWindow ?: return
        hide()
        view =
            UIView(frame = window.bounds).also {
                it.backgroundColor = UIColor.systemBackgroundColor
                it.autoresizingMask = UIViewAutoresizingFlexibleWidth or UIViewAutoresizingFlexibleHeight
                window.addSubview(it)
            }
    }

    fun hide() {
        view?.removeFromSuperview()
        view = null
    }
}
