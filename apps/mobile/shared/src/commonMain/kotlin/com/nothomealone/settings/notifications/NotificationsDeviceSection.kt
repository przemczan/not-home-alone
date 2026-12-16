package com.nothomealone.settings.notifications

import androidx.compose.runtime.Composable

/**
 * What design 5.2 shows above quiet hours about this phone: whether Android shows the app's notifications,
 * with "Turn on notifications" or "Open Android settings", and on the F-Droid build the UnifiedPush
 * distributor note. Push notifications in the mobile app binds its own in Koin, replacing [None]; Settings
 * draws whichever is bound and builds no permission or distributor logic of its own. It draws the width of
 * the screen and pads itself, as the design's alert sits 16 dp in, so [None] leaves no gap.
 */
interface NotificationsDeviceSection {
    @Composable
    fun Content()

    /** Draws nothing, until push binds its own. */
    data object None : NotificationsDeviceSection {
        @Composable
        override fun Content() = Unit
    }
}
