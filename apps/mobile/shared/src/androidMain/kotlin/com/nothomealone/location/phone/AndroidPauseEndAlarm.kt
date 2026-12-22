package com.nothomealone.location.phone

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.AlarmManagerCompat
import androidx.core.content.getSystemService
import kotlin.time.Instant

/**
 * Wakes the app with an inexact alarm when the member's pause ends, in Doze too, and [PauseEndReceiver] starts
 * sharing again. An exact alarm would need a permission the app can't ask for; a few minutes late is fine.
 * Android drops alarms at a reboot, after which the boot receiver starts the service, which finds the pause again.
 */
class AndroidPauseEndAlarm(
    private val context: Context,
) : PauseEndAlarm {
    override fun set(time: Instant) {
        val alarms = context.getSystemService<AlarmManager>() ?: return
        AlarmManagerCompat.setAndAllowWhileIdle(alarms, AlarmManager.RTC_WAKEUP, time.toEpochMilliseconds(), wakeUp())
    }

    override fun cancel() {
        context.getSystemService<AlarmManager>()?.cancel(wakeUp())
    }

    /** The same each time, so setting it again replaces the one before. */
    private fun wakeUp(): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            0,
            Intent(context, PauseEndReceiver::class.java).setAction(PauseEndReceiver.ACTION),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
}
