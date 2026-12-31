package com.nothomealone.platform

import android.app.TimePickerDialog
import android.text.format.DateFormat
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.platform.LocalContext
import com.nothomealone.applock.LocalAppLockState
import com.nothomealone.applock.WindowsInUse
import com.nothomealone.applock.whileCovered
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalTime
import org.koin.compose.koinInject

/** The framework's TimePickerDialog, in the activity's theme: no Material dependency. */
@Composable
actual fun rememberTimePicker(): TimePicker {
    val context = LocalContext.current
    val appLock = LocalAppLockState.current
    val windowsInUse = koinInject<WindowsInUse>()
    val scope = rememberCoroutineScope()
    return remember(context, appLock, windowsInUse, scope) {
        object : TimePicker {
            override fun pickTime(
                initial: LocalTime,
                onPicked: (LocalTime) -> Unit,
            ) {
                val dialog =
                    TimePickerDialog(
                        context,
                        { _, hour, minute -> onPicked(LocalTime(hour, minute)) },
                        initial.hour,
                        initial.minute,
                        DateFormat.is24HourFormat(context),
                    )
                // A window of its own, it would lie over the app lock.
                val underLock = scope.launch { appLock.whileCovered { covered -> if (covered) dialog.hide() else dialog.show() } }
                dialog.window?.let { windowsInUse.follow(it.decorView) }
                dialog.setOnDismissListener { underLock.cancel() }
            }
        }
    }
}
