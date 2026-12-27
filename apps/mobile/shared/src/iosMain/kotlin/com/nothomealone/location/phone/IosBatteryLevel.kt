package com.nothomealone.location.phone

import platform.Foundation.NSNotificationCenter
import platform.Foundation.NSOperationQueue
import platform.UIKit.UIDevice
import platform.UIKit.UIDeviceBatteryLevelDidChangeNotification
import kotlin.concurrent.Volatile
import kotlin.math.roundToInt

/** Follows the battery for the app's whole life, as only the main thread may read it. Made on the main thread. */
internal class IosBatteryLevel : BatteryLevel {
    private val device = UIDevice.currentDevice

    @Volatile
    private var level: Float

    init {
        device.batteryMonitoringEnabled = true
        level = device.batteryLevel
        NSNotificationCenter.defaultCenter.addObserverForName(
            UIDeviceBatteryLevelDidChangeNotification,
            `object` = null,
            queue = NSOperationQueue.mainQueue,
        ) { level = device.batteryLevel }
    }

    /** iOS answers a negative level when it can't tell, as in the Simulator. */
    override fun percent(): Int? = level.takeIf { it >= 0 }?.let { (it * WHOLE).roundToInt() }

    private companion object {
        const val WHOLE = 100
    }
}
