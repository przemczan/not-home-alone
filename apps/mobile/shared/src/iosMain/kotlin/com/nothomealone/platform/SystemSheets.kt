package com.nothomealone.platform

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import platform.UIKit.UIApplication
import platform.UIKit.UIViewController
import platform.UIKit.UIWindow
import platform.UIKit.UIWindowScene
import platform.darwin.dispatch_async
import platform.darwin.dispatch_get_main_queue
import kotlin.coroutines.resume

/** The app's window on screen; null while none is, such as in the background. */
internal val shownWindow: UIWindow?
    get() =
        UIApplication.sharedApplication.connectedScenes
            .filterIsInstance<UIWindowScene>()
            .firstNotNullOfOrNull { it.keyWindow }

/** Shows [sheet] over the app and whatever already covers it. Answers false when the app isn't on screen. Main thread only. */
internal fun showOverApp(sheet: UIViewController): Boolean {
    var top = shownWindow?.rootViewController ?: return false
    while (true) {
        top = top.presentedViewController?.takeUnless { it.isBeingDismissed() } ?: break
    }
    top.presentViewController(sheet, animated = true, completion = null)
    return true
}

/** Closes [sheet] with anything shown over it; nothing when it is already closed. Main thread only. */
internal fun closeSheet(sheet: UIViewController) {
    sheet.presentingViewController?.dismissViewControllerAnimated(true, completion = null)
}

/** A sheet of the system's to show, with the [delegate] that hears what the member did on it. */
internal class SystemSheet(
    val controller: UIViewController,
    val delegate: Any,
)

/**
 * Shows the sheet [make] gives and waits for its first answer; [notShown] when the app isn't on screen. When the
 * caller is cancelled, the sheet closes.
 */
internal suspend fun <T> answerOfSheet(
    notShown: T,
    make: (answer: (T) -> Unit) -> SystemSheet,
): T =
    withContext(Dispatchers.Main) {
        suspendCancellableCoroutine { continuation ->
            val sheet = make { answer -> if (continuation.isActive) continuation.resume(answer) }
            // Holding the sheet here also keeps its delegate while it is open, as UIKit doesn't.
            continuation.invokeOnCancellation { dispatch_async(dispatch_get_main_queue()) { closeSheet(sheet.controller) } }
            if (!showOverApp(sheet.controller)) continuation.resume(notShown)
        }
    }
