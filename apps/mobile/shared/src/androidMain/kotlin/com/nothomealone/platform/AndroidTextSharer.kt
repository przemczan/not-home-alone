package com.nothomealone.platform

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent

/**
 * The [TextSharer] on Android: `ACTION_SEND` of plain text through the system's chooser, started from the
 * activity on screen when there is one, so the share sheet sits on the app's own task.
 */
class AndroidTextSharer(
    private val appContext: Context,
    private val shownActivity: ShownActivity,
) : TextSharer {
    override fun share(text: String): Boolean {
        val send = Intent(Intent.ACTION_SEND).setType(TEXT_TYPE).putExtra(Intent.EXTRA_TEXT, text)
        val chooser = Intent.createChooser(send, null)
        // The app takes shared text into chat (design 7.8), where codes and keys mustn't go.
        appContext.packageManager.getLaunchIntentForPackage(appContext.packageName)?.component?.let {
            chooser.putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, arrayOf(it))
        }
        val context = shownActivity.current ?: appContext
        if (context !is Activity) chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try {
            context.startActivity(chooser)
            true
        } catch (_: ActivityNotFoundException) {
            false
        }
    }

    private companion object {
        const val TEXT_TYPE = "text/plain"
    }
}
