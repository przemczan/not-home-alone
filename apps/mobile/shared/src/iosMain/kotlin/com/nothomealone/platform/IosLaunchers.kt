package com.nothomealone.platform

import platform.Foundation.NSURL
import platform.Foundation.NSURLComponents
import platform.Foundation.NSURLQueryItem
import platform.UIKit.UIApplication

/**
 * Hands web links to the phone's default browser.
 *
 * [openInTab] is a stand-in until "Sign-in, secure storage and live updates on iOS" shows pages inside the app
 * (docs/mobile-app/decisions/0033).
 */
internal object IosBrowserLauncher : BrowserLauncher {
    override fun openInTab(url: String): Boolean = openExternally(url)

    override fun openExternally(url: String): Boolean = NSURL.URLWithString(url)?.let(::openUrl) ?: false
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
