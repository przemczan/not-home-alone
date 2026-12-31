package com.nothomealone.platform

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.view.View
import android.view.Window
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.DialogWindowProvider

/**
 * FLAG_SECURE on the activity's window, which Recents pictures, and on the window of the sheet or dialog
 * this is drawn in, as a modal is a window of its own. Each flag goes on leaving, unless [SecureWindows] knows another who needs it.
 */
@Composable
internal actual fun SecureWindow() {
    val view = LocalView.current
    DisposableEffect(view) {
        val windows = listOfNotNull(view.context.activity()?.window, view.dialogWindow()).distinct()
        val owner = Any()
        windows.forEach { SecureWindows.secure(it, owner) }
        onDispose { windows.forEach { SecureWindows.release(it, owner) } }
    }
}

private tailrec fun Context.activity(): Activity? =
    when (this) {
        is Activity -> this
        is ContextWrapper -> baseContext.activity()
        else -> null
    }

private fun View.dialogWindow(): Window? =
    generateSequence(this as Any) { (it as? View)?.parent }
        .filterIsInstance<DialogWindowProvider>()
        .firstOrNull()
        ?.window
