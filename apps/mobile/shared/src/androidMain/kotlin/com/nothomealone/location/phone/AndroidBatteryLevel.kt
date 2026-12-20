package com.nothomealone.location.phone

import android.content.Context
import android.os.BatteryManager

/**
 * The battery's charge from `BatteryManager`, read with each fix (location 0008). Android answers
 * `Integer.MIN_VALUE` for a phone that can't tell, which is null here.
 */
class AndroidBatteryLevel(
    context: Context,
) : BatteryLevel {
    private val battery = context.getSystemService(BatteryManager::class.java)

    override fun percent(): Int? = battery?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)?.takeIf { it in 0..100 }
}
