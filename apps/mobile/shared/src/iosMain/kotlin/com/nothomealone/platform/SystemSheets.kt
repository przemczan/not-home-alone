package com.nothomealone.platform

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import platform.UIKit.UIAdaptivePresentationControllerDelegateProtocol
import platform.UIKit.UIApplication
import platform.UIKit.UIPresentationController
import platform.UIKit.UIViewController
import platform.UIKit.UIWindow
import platform.UIKit.UIWindowScene
import platform.UIKit.presentationController
import platform.darwin.NSObject
import platform.darwin.dispatch_async
import platform.darwin.dispatch_get_main_queue
import kotlin.coroutines.resume
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds

/** The window with the app's screens, also while the app lock's own lies over it; null when iOS started the app without showing it. */
internal val shownWindow: UIWindow?
    get() =
        UIApplication.sharedApplication.connectedScenes
            .filterIsInstance<UIWindowScene>()
            .flatMap { it.windows }
            .filterIsInstance<UIWindow>()
            .firstOrNull { it.rootViewController is AppViewController }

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

/** A sheet of the system's to show, with the [delegate] of its own that hears what the member did on it. */
internal class SystemSheet(
    val controller: UIViewController,
    val delegate: Any? = null,
)

/**
 * Shows the sheet [make] gives, waits for its first answer and until it is gone, so another can be shown right after.
 * [backedOut] when the member swiped it away, or when the app isn't on screen. When the caller is cancelled, the sheet
 * closes.
 */
internal suspend fun <T> answerOfSheet(
    backedOut: T,
    make: (answer: (T) -> Unit) -> SystemSheet,
): T =
    withContext(Dispatchers.Main) {
        var shown: OpenSheet? = null
        val given =
            suspendCancellableCoroutine { continuation ->
                val answer = { answer: T -> if (continuation.isActive) continuation.resume(answer) }
                val sheet = OpenSheet(make(answer)) { answer(backedOut) }
                shown = sheet
                continuation.invokeOnCancellation { dispatch_async(dispatch_get_main_queue()) { closeSheet(sheet.controller) } }
                if (!showOverApp(sheet.controller)) continuation.resume(backedOut)
            }
        withTimeoutOrNull(CLOSING_WAIT) { while (shown?.isShown == true) delay(CLOSING_CHECK) }
        given
    }

/** Holds a [sheet] with its delegate while it is open, as UIKit doesn't, and hears of a swipe down, which not every sheet tells. */
private class OpenSheet(
    private val sheet: SystemSheet,
    private val onSwipedAway: () -> Unit,
) : NSObject(),
    UIAdaptivePresentationControllerDelegateProtocol {
    val controller get() = sheet.controller
    val isShown get() = controller.presentingViewController != null

    init {
        controller.presentationController?.delegate = this
    }

    override fun presentationControllerDidDismiss(presentationController: UIPresentationController) = onSwipedAway()
}

/** Longer than a sheet takes to close; the caller goes on then all the same. */
private val CLOSING_WAIT = 2.seconds
private val CLOSING_CHECK = 20.milliseconds
