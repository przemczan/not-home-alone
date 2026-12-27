package com.nothomealone.platform

import androidx.compose.runtime.Composable
import androidx.compose.ui.uikit.LocalUIViewController
import kotlinx.cinterop.ExperimentalForeignApi
import platform.UIKit.UIStatusBarStyle
import platform.UIKit.UIStatusBarStyleDefault
import platform.UIKit.UIStatusBarStyleLightContent
import platform.UIKit.UIUserInterfaceStyle
import platform.UIKit.UIViewAutoresizingFlexibleHeight
import platform.UIKit.UIViewAutoresizingFlexibleWidth
import platform.UIKit.UIViewController
import platform.UIKit.addChildViewController
import platform.UIKit.didMoveToParentViewController

/**
 * The root of the app's window, around Compose's [screens]: iOS asks only the root how the status bar looks, and
 * Compose's own controller can't be told.
 */
@OptIn(ExperimentalForeignApi::class)
internal class AppViewController(
    private val screens: UIViewController,
) : UIViewController(nibName = null, bundle = null) {
    /** Light or dark for the whole window: the status bar, the keyboard and the system's sheets too. */
    var interfaceStyle = UIUserInterfaceStyle.UIUserInterfaceStyleUnspecified
        set(value) {
            field = value
            styleWindow()
        }

    /** White status bar icons whatever the theme, over what is always black. */
    var lightStatusBar = false
        set(value) {
            field = value
            setNeedsStatusBarAppearanceUpdate()
        }

    override fun viewDidLoad() {
        super.viewDidLoad()
        addChildViewController(screens)
        screens.view.setFrame(view.bounds)
        screens.view.autoresizingMask = UIViewAutoresizingFlexibleWidth or UIViewAutoresizingFlexibleHeight
        view.addSubview(screens.view)
        screens.didMoveToParentViewController(this)
    }

    override fun viewDidAppear(animated: Boolean) {
        super.viewDidAppear(animated)
        // The theme can be read before there is a window to style.
        styleWindow()
    }

    override fun preferredStatusBarStyle(): UIStatusBarStyle = if (lightStatusBar) UIStatusBarStyleLightContent else UIStatusBarStyleDefault

    private fun styleWindow() {
        viewIfLoaded?.window?.overrideUserInterfaceStyle = interfaceStyle
    }
}

/** The window's root, from any screen. */
@Composable
internal fun currentAppViewController(): AppViewController? = LocalUIViewController.current.parentViewController as? AppViewController
