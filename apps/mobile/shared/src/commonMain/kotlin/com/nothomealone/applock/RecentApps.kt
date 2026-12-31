package com.nothomealone.applock

/** How this phone keeps the app's screens out of the recent apps while the app lock is on (docs/mobile-app/decisions/0043). */
class RecentApps(
    /** Whether hiding them there blocks screenshots too, as on Android 8 to 12, which the setting then says. */
    val hidingBlocksScreenshots: Boolean,
)
