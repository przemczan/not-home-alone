package com.nothomealone.platform

import com.nothomealone.auth.AppLinkInbox
import platform.AuthenticationServices.ASWebAuthenticationPresentationContextProvidingProtocol
import platform.AuthenticationServices.ASWebAuthenticationSession
import platform.Foundation.NSURL
import platform.Foundation.NSURLComponents
import platform.Foundation.NSURLQueryItem
import platform.UIKit.UIApplication
import platform.UIKit.UIWindow
import platform.UIKit.UIWindowScene
import platform.darwin.NSObject

/**
 * Signs in on the system's browser sheet, whose return on [signInReturnScheme] goes to [appLinkInbox], and opens
 * every other page in the phone's browser. The sheet shares that browser's cookies, so a page of the server opened
 * from the app finds the member signed in; a browser view inside the app would keep cookies of its own.
 */
internal class IosBrowserLauncher(
    private val signInReturnScheme: String,
    private val appLinkInbox: AppLinkInbox,
) : BrowserLauncher {
    // iOS keeps neither while the sheet is open.
    private var signInSheet: ASWebAuthenticationSession? = null
    private val anchor = ShownWindow()

    override fun openSignIn(url: String): Boolean {
        val page = NSURL.URLWithString(url) ?: return false
        signInSheet?.cancel()
        val sheet =
            ASWebAuthenticationSession(uRL = page, callbackURLScheme = signInReturnScheme) { link, _ ->
                // No link: the member closed the sheet, which leaves the sign-in screen as it was.
                link?.absoluteString?.let(appLinkInbox::deliver)
            }
        sheet.presentationContextProvider = anchor
        signInSheet = sheet
        return sheet.start()
    }

    override fun openInTab(url: String): Boolean = openExternally(url)

    override fun openExternally(url: String): Boolean = NSURL.URLWithString(url)?.let(::openUrl) ?: false
}

/** The app's window, which the sign-in sheet opens over. */
private class ShownWindow :
    NSObject(),
    ASWebAuthenticationPresentationContextProvidingProtocol {
    override fun presentationAnchorForWebAuthenticationSession(session: ASWebAuthenticationSession): UIWindow? =
        UIApplication.sharedApplication.connectedScenes
            .filterIsInstance<UIWindowScene>()
            .firstNotNullOfOrNull { it.keyWindow }
}

/** Opens places in Apple Maps, by the link it answers whether or not the member kept the app. */
internal object IosMapsLauncher : MapsLauncher {
    override fun openPlace(place: String): Boolean = openMaps("q" to place)

    override fun openSpot(
        latitude: Double,
        longitude: Double,
        name: String,
    ): Boolean = openMaps("ll" to "$latitude,$longitude", "q" to name)

    private fun openMaps(vararg query: Pair<String, String>): Boolean {
        val link = NSURLComponents(string = "https://maps.apple.com/")
        link.queryItems = query.map { (name, value) -> NSURLQueryItem(name = name, value = value) }
        return link.URL?.let(::openUrl) ?: false
    }
}

// iOS says later whether an app took the link, and every iPhone opens web links, so it counts as opened.
private fun openUrl(url: NSURL): Boolean {
    UIApplication.sharedApplication.openURL(url, options = emptyMap<Any?, Any>(), completionHandler = null)
    return true
}
