package com.nothomealone.settings.notifications

import androidx.compose.runtime.Composable
import com.nothomealone.modules.NotificationSettingsPart

/**
 * What Settings › Notifications shows first, about this phone: push's switch, or what stops push here and leads to the
 * fix. Push binds its own in Koin (PushDeviceSection); [None] is for tests and previews. Settings draws whichever is
 * bound and builds no permission or distributor logic of its own.
 */
interface NotificationsDeviceSection {
    @Composable
    fun phonePush(): PhonePush

    /** Draws nothing, as in tests of the settings alone. */
    data object None : NotificationsDeviceSection {
        @Composable
        override fun phonePush() = PhonePush(off = false, part = NotificationSettingsPart())
    }
}

/** Push on this phone: whether it is known to be [off], which the status line says, and its [part] of the screen. */
class PhonePush(
    val off: Boolean,
    val part: NotificationSettingsPart,
)
