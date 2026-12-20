package com.nothomealone.location.phone

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorManager
import android.hardware.TriggerEvent
import android.hardware.TriggerEventListener
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.emptyFlow

/**
 * The `TYPE_SIGNIFICANT_MOTION` sensor, in both builds (docs/location/android.md#modes): a trigger sensor
 * that fires once, from a low-power chip, when the phone is carried somewhere, and must be armed again
 * after each. A phone without it gives no signals and stays on time-based fixes.
 */
class SignificantMotionDetector(
    context: Context,
) : MovementDetector {
    private val sensors = context.getSystemService(SensorManager::class.java)

    override fun signals(): Flow<MovementSignal> {
        val sensor = sensors?.getDefaultSensor(Sensor.TYPE_SIGNIFICANT_MOTION) ?: return emptyFlow()
        return callbackFlow {
            val listener =
                object : TriggerEventListener() {
                    override fun onTrigger(event: TriggerEvent?) {
                        trySend(MovementSignal.Started)
                        sensors.requestTriggerSensor(this, sensor)
                    }
                }
            sensors.requestTriggerSensor(listener, sensor)
            awaitClose { sensors.cancelTriggerSensor(listener, sensor) }
        }
    }
}
