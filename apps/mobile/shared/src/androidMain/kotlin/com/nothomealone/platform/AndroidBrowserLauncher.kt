package com.nothomealone.platform

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsIntent

/**
 * The [BrowserLauncher] on Android: a Custom Tab from the browser that offers one, else the default
 * browser through `ACTION_VIEW`. It opens from the activity on screen when there is one, so the tab sits
 * on the app's own task and the app link's return lands back in it.
 */
class AndroidBrowserLauncher(
    private val appContext: Context,
    private val shownActivity: ShownActivity,
) : BrowserLauncher {
    override fun openInTab(url: String): Boolean {
        val context = launchContext()
        if (CustomTabsClient.getPackageName(context, null) != null) {
            val tab = CustomTabsIntent.Builder().setShowTitle(true).build()
            if (context !is Activity) tab.intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            try {
                tab.launchUrl(context, Uri.parse(url))
                return true
            } catch (_: ActivityNotFoundException) {
                // The browser went away between the lookup and the launch: the default browser below.
            }
        }
        return openExternally(url)
    }

    override fun openExternally(url: String): Boolean {
        val context = launchContext()
        val view = Intent(Intent.ACTION_VIEW, Uri.parse(url))
        if (context !is Activity) view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try {
            context.startActivity(view)
            true
        } catch (_: ActivityNotFoundException) {
            false
        }
    }

    private fun launchContext(): Context = shownActivity.current ?: appContext
}
