package com.nothomealone.platform

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri

/**
 * The [MapsLauncher] on Android: a `geo:` search for the place through `ACTION_VIEW`, which any maps app
 * answers. It opens from the activity on screen when there is one, as [AndroidBrowserLauncher] does.
 */
class AndroidMapsLauncher(
    private val appContext: Context,
    private val shownActivity: ShownActivity,
) : MapsLauncher {
    override fun openPlace(place: String): Boolean {
        val context = shownActivity.current ?: appContext
        val view = Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=" + Uri.encode(place)))
        if (context !is Activity) view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try {
            context.startActivity(view)
            true
        } catch (_: ActivityNotFoundException) {
            false
        }
    }
}
