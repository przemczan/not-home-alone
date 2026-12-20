package com.nothomealone.location

import android.Manifest
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import com.google.android.gms.location.ActivityRecognition
import com.google.android.gms.location.ActivityTransition
import com.google.android.gms.location.ActivityTransitionRequest
import com.google.android.gms.location.ActivityTransitionResult
import com.google.android.gms.location.DetectedActivity
import com.nothomealone.location.phone.MovementDetector
import com.nothomealone.location.phone.MovementSignal
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.merge

/**
 * Play services' activity transitions, in the Play build only and only when the member granted "Physical
 * activity" (docs/location/android.md#modes): walking, running, cycling or driving starts moving, still
 * stops it. Play services delivers them by a broadcast to a receiver registered while signals are
 * collected; the intent names this app's package, and is mutable as Play services fills in the result.
 * Without the permission it gives no signals, and the next run of the service asks again.
 */
class ActivityTransitionDetector(
    private val context: Context,
) : MovementDetector {
    private val client = ActivityRecognition.getClient(context)

    // The permission is checked first, and a refusal caught.
    @SuppressLint("MissingPermission")
    override fun signals(): Flow<MovementSignal> {
        if (!granted()) return emptyFlow()
        return callbackFlow {
            val receiver =
                object : BroadcastReceiver() {
                    override fun onReceive(
                        context: Context,
                        intent: Intent,
                    ) {
                        if (!ActivityTransitionResult.hasResult(intent)) return
                        ActivityTransitionResult
                            .extractResult(intent)
                            ?.transitionEvents
                            ?.forEach { event -> signalOf(event.activityType)?.let { trySend(it) } }
                    }
                }
            ContextCompat.registerReceiver(context, receiver, IntentFilter(ACTION), ContextCompat.RECEIVER_NOT_EXPORTED)
            val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
            val transitions =
                PendingIntent.getBroadcast(
                    context,
                    0,
                    Intent(ACTION).setPackage(context.packageName),
                    PendingIntent.FLAG_UPDATE_CURRENT or mutable,
                )
            try {
                client.requestActivityTransitionUpdates(request, transitions)
            } catch (_: SecurityException) {
                // Revoked meanwhile: no signals.
            }
            awaitClose {
                try {
                    client.removeActivityTransitionUpdates(transitions)
                } catch (_: SecurityException) {
                    // Revoked meanwhile: Play services dropped the request with it.
                }
                context.unregisterReceiver(receiver)
            }
        }
    }

    private fun granted(): Boolean {
        val permission =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) Manifest.permission.ACTIVITY_RECOGNITION else PLAY_ACTIVITY_RECOGNITION
        return ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED
    }

    private companion object {
        const val ACTION = "com.nothomealone.location.ACTIVITY_TRANSITION"

        /** Play services' own permission below Android 10, granted at install. */
        const val PLAY_ACTIVITY_RECOGNITION = "com.google.android.gms.permission.ACTIVITY_RECOGNITION"

        val starts = listOf(DetectedActivity.WALKING, DetectedActivity.RUNNING, DetectedActivity.ON_BICYCLE, DetectedActivity.IN_VEHICLE)

        val request =
            ActivityTransitionRequest(
                (starts + DetectedActivity.STILL).map { activity ->
                    ActivityTransition
                        .Builder()
                        .setActivityType(activity)
                        .setActivityTransition(ActivityTransition.ACTIVITY_TRANSITION_ENTER)
                        .build()
                },
            )

        /** Only entering transitions are asked for. */
        fun signalOf(activity: Int): MovementSignal? =
            when (activity) {
                in starts -> MovementSignal.Started
                DetectedActivity.STILL -> MovementSignal.Stopped
                else -> null
            }
    }
}

/** Movement as any of [detectors] senses it: in the Play build, activity transitions and significant motion. */
class AnyMovementDetector(
    private vararg val detectors: MovementDetector,
) : MovementDetector {
    override fun signals(): Flow<MovementSignal> = merge(*detectors.map { it.signals() }.toTypedArray())
}
