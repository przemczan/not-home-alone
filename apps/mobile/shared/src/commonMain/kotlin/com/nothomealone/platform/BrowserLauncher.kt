package com.nothomealone.platform

/**
 * Opens web pages outside the app. Sign-in, Settings and Profile use it for every web link, so they all
 * open the same way (docs/mobile-app/decisions/0016).
 */
interface BrowserLauncher {
    /**
     * Opens the server's sign-in page [url], whose return on the app's own link reaches the `AppLinkInbox`
     * (docs/mobile-app/decisions/0023). Answers false when nothing on the phone can open it.
     */
    fun openSignIn(url: String): Boolean = openInTab(url)

    /**
     * Opens [url] in a Custom Tab, or in the default browser on iOS and when no browser offers Custom Tabs.
     * Answers false when nothing on the phone can open it.
     */
    fun openInTab(url: String): Boolean

    /**
     * Hands [url] to whichever app handles it, such as a store link to the Play Store or F-Droid. Answers
     * false when nothing on the phone can open it.
     */
    fun openExternally(url: String): Boolean
}
