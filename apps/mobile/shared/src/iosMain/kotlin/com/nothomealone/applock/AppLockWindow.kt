package com.nothomealone.applock

import androidx.compose.runtime.getValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.window.ComposeUIViewController
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.InPhoneLook
import com.nothomealone.auth.AuthRepository
import com.nothomealone.platform.AppViewController
import com.nothomealone.platform.shownWindow
import com.nothomealone.ui.theme.DarkColors
import com.nothomealone.ui.theme.LightColors
import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import org.koin.compose.koinInject
import platform.CoreGraphics.CGRectMake
import platform.Foundation.NSNotificationCenter
import platform.Foundation.NSOperationQueue
import platform.UIKit.NSLayoutConstraint
import platform.UIKit.UIAccessibilityPostNotification
import platform.UIKit.UIAccessibilityScreenChangedNotification
import platform.UIKit.UIApplicationDidBecomeActiveNotification
import platform.UIKit.UIApplicationWillResignActiveNotification
import platform.UIKit.UIColor
import platform.UIKit.UIImage
import platform.UIKit.UIImageView
import platform.UIKit.UIUserInterfaceStyle
import platform.UIKit.UIViewAutoresizingFlexibleHeight
import platform.UIKit.UIViewAutoresizingFlexibleWidth
import platform.UIKit.UIViewController
import platform.UIKit.UIWindow
import platform.UIKit.UIWindowLevelAlert
import platform.UIKit.accessibilityElementsHidden
import platform.UIKit.addChildViewController
import platform.UIKit.colorWithDynamicProvider
import platform.UIKit.didMoveToParentViewController
import platform.UIKit.endEditing

/**
 * The app lock's own window, over the app's with every system sheet in it (docs/mobile-app/decisions/0043): the lock
 * screen while locked, and a plain cover with the app's mark while the app isn't in use, which is what the app switcher
 * shows. The cover is UIKit's own, as iOS takes its picture of the app before Compose would draw one. Main thread only.
 */
internal class AppLockWindow(
    private val appLock: AppLock,
) {
    // In place, so the cover is there before iOS goes on with what made the app inactive.
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var shown: Shown? = null

    /** Follows the lock and whether the app is in use, for the app's life; called once. */
    fun follow() {
        onNotification(UIApplicationWillResignActiveNotification) { appLock.setInUse(false) }
        onNotification(UIApplicationDidBecomeActiveNotification) { appLock.setInUse(true) }
        scope.launch { appLock.state.collect(::show) }
    }

    private fun show(state: AppLockState) {
        // Until the setting is read there may be no lock, and the app draws only its background.
        if (!state.covers || state.phase == AppLockPhase.Reading) return close()
        val app = shownWindow ?: return
        // iOS can take the window's scene away while the app is in the background, and give it another. Not `!==`: Kotlin
        // can wrap the same window anew each time it is read, and the lock screen must stay as it was.
        if (shown?.app != app) {
            close()
            shown = Shown(app)
        }
        shown?.setLocked(state.phase == AppLockPhase.Locked, inUse = state.inUse)
    }

    private fun close() {
        shown?.close()
        shown = null
    }

    private fun onNotification(
        name: String?,
        action: () -> Unit,
    ) {
        NSNotificationCenter.defaultCenter.addObserverForName(name, `object` = null, queue = NSOperationQueue.mainQueue) { action() }
    }
}

/** The lock's window over [app], from when it opens until [close]. */
@OptIn(ExperimentalForeignApi::class)
private class Shown(
    val app: UIWindow,
) {
    private val cover = CoverViewController()
    private val window =
        UIWindow(frame = app.bounds).also {
            it.windowScene = app.windowScene
            it.windowLevel = UIWindowLevelAlert + 1
            it.overrideUserInterfaceStyle = app.overrideUserInterfaceStyle
            it.rootViewController = cover
            it.hidden = false
        }
    private var isLocked = false

    init {
        app.accessibilityElementsHidden = true
    }

    fun setLocked(
        locked: Boolean,
        inUse: Boolean,
    ) {
        if (locked && !isLocked) {
            isLocked = true
            // The keyboard is a window over this one, and types into whichever window is key.
            app.endEditing(true)
            window.makeKeyWindow()
        }
        val showsLockScreen = locked && inUse
        if (cover.showsLockScreen == showsLockScreen) return
        cover.showsLockScreen = showsLockScreen
        if (showsLockScreen) tellVoiceOver()
    }

    fun close() {
        app.accessibilityElementsHidden = false
        window.hidden = true
        window.rootViewController = null
        window.windowScene = null
        if (!isLocked) return
        app.makeKeyWindow()
        tellVoiceOver()
    }

    /** VoiceOver goes to the new screen, rather than staying on what is gone. */
    private fun tellVoiceOver() = UIAccessibilityPostNotification(UIAccessibilityScreenChangedNotification, null)
}

/** The plain cover, with the lock screen over it once it [showsLockScreen]. */
@OptIn(ExperimentalForeignApi::class)
private class CoverViewController : UIViewController(nibName = null, bundle = null) {
    private var lockScreen: UIViewController? = null

    var showsLockScreen = false
        set(value) {
            field = value
            if (value && lockScreen == null) lockScreen = lockScreenViewController().also(::addOver)
            lockScreen?.view?.hidden = !value
        }

    override fun viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = coverColor
        val mark = UIImageView(image = UIImage.imageNamed("LogoMark"))
        mark.setFrame(CGRectMake(0.0, 0.0, MARK_SIZE, MARK_SIZE))
        mark.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(mark)
        NSLayoutConstraint.activateConstraints(
            listOf(
                mark.centerXAnchor.constraintEqualToAnchor(view.centerXAnchor),
                mark.centerYAnchor.constraintEqualToAnchor(view.centerYAnchor),
                mark.widthAnchor.constraintEqualToConstant(MARK_SIZE),
                mark.heightAnchor.constraintEqualToConstant(MARK_SIZE),
            ),
        )
    }

    private fun addOver(child: UIViewController) {
        addChildViewController(child)
        child.view.setFrame(view.bounds)
        child.view.autoresizingMask = UIViewAutoresizingFlexibleWidth or UIViewAutoresizingFlexibleHeight
        view.addSubview(child.view)
        child.didMoveToParentViewController(this)
    }
}

private const val MARK_SIZE = 100.0

/** The app's own background, in the light or dark look of the window. */
private val coverColor =
    UIColor.colorWithDynamicProvider { traits ->
        val isDark = traits?.userInterfaceStyle == UIUserInterfaceStyle.UIUserInterfaceStyleDark
        (if (isDark) DarkColors else LightColors).background.toUIColor()
    }

/** In an [AppViewController], which gives its window the look of the theme this phone chose. */
private fun lockScreenViewController(): UIViewController =
    AppViewController(
        ComposeUIViewController {
            InPhoneLook {
                val appLock = koinInject<AppLock>()
                val state by appLock.state.collectAsStateWithLifecycle()
                val session by koinInject<AuthRepository>().session.collectAsStateWithLifecycle()
                // iOS lets no app hide itself, so Back does nothing here.
                LockScreenOfMember(session = session, appLock = appLock, state = state, onHideApp = {})
            }
        },
    )

private fun Color.toUIColor(): UIColor =
    UIColor(red = red.toDouble(), green = green.toDouble(), blue = blue.toDouble(), alpha = alpha.toDouble())
