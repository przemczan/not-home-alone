package com.nothomealone.settings.notifications

import androidx.compose.runtime.Composable

/**
 * What design 5.2 shows above quiet hours about this phone: whether Android shows the app's notifications,
 * with "Turn on notifications" or "Open Android settings", and on the F-Droid build the UnifiedPush
 * distributor note. Push binds its own in Koin (PushDeviceSection); [None] is for tests and previews. Settings
 * draws whichever is bound and builds no permission or distributor logic of its own. It draws the width of
 * the screen and pads itself, as the design's alert sits 16 dp in, so [None] leaves no gap.
 */
interface NotificationsDeviceSection {
    @Composable
    fun Content()

    /** Draws nothing, as in tests of the settings alone. */
    data object None : NotificationsDeviceSection {
        @Composable
        override fun Content() = Unit
    }
}
