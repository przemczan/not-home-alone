package com.nothomealone.location.phone

import android.app.AlarmManager
import android.app.Application
import android.content.ComponentName
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.time.Instant

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class AndroidPauseEndAlarmTest {
    private val application: Application = ApplicationProvider.getApplicationContext()
    private val alarms = shadowOf(application.getSystemService(AlarmManager::class.java))

    @Test
    fun wakesThePauseEndReceiverAtTheLastEndSetInDozeTooUntilCancelled() {
        val alarm = AndroidPauseEndAlarm(application)

        alarm.set(Instant.parse("2026-12-16T17:00:00Z"))
        alarm.set(Instant.parse("2026-12-16T18:00:00Z"))

        val scheduled = alarms.scheduledAlarms.single()
        assertEquals(Instant.parse("2026-12-16T18:00:00Z").toEpochMilliseconds(), scheduled.triggerAtMs)
        assertTrue(scheduled.isAllowWhileIdle)
        val intent = shadowOf(scheduled.operation).savedIntent
        assertEquals(ComponentName(application, PauseEndReceiver::class.java), intent.component)
        assertEquals(PauseEndReceiver.ACTION, intent.action)

        alarm.cancel()

        assertEquals(emptyList<Any>(), alarms.scheduledAlarms)
    }
}
