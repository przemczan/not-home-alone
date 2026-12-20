package com.nothomealone.notifications.push

import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Build
import android.os.PowerManager

/**
 * How a push reached the phone, as far as Android tells, for the log of an action's push such as "locate now"
 * (docs/location/measuring.md#testing-locate-now). The UnifiedPush connector hands over only the decrypted
 * content: neither it nor the embedded FCM distributor passes on FCM's original or delivered priority, so the
 * priority reads `unknown`, and Doze and the app's standby bucket, which decide whether Android lets the app
 * start its service from the background, stand beside it.
 */
internal fun pushDelivery(context: Context): String {
    val power = context.getSystemService(PowerManager::class.java)
    val parts =
        listOfNotNull(
            "priority=unknown",
            power?.let { "doze=${if (it.isDeviceIdleMode) "on" else "off"}" },
            standbyBucket(context)?.let { "bucket=$it" },
        )
    return parts.joinToString(", ")
}

private fun standbyBucket(context: Context): String? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return null
    val bucket = context.getSystemService(UsageStatsManager::class.java)?.appStandbyBucket ?: return null
    return when (bucket) {
        UsageStatsManager.STANDBY_BUCKET_ACTIVE -> "active"
        UsageStatsManager.STANDBY_BUCKET_WORKING_SET -> "working set"
        UsageStatsManager.STANDBY_BUCKET_FREQUENT -> "frequent"
        UsageStatsManager.STANDBY_BUCKET_RARE -> "rare"
        STANDBY_BUCKET_RESTRICTED -> "restricted"
        else -> bucket.toString()
    }
}

/** `UsageStatsManager.STANDBY_BUCKET_RESTRICTED`, from Android 11, where the app can't start services from a push. */
private const val STANDBY_BUCKET_RESTRICTED = 45
