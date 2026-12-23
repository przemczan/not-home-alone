package com.nothomealone.settings.sessions

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_sessions_device_app
import com.nothomealone.resources.accounts_sessions_device_browser_on_system
import com.nothomealone.resources.accounts_sessions_device_unknown
import com.nothomealone.resources.accounts_settings_mobile_app_on_device
import com.nothomealone.resources.accounts_settings_mobile_day_at_time
import com.nothomealone.resources.accounts_settings_mobile_device_used
import com.nothomealone.resources.accounts_settings_mobile_shared_device_used
import com.nothomealone.resources.ic_circle_help
import com.nothomealone.resources.ic_laptop
import com.nothomealone.resources.ic_monitor
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.usedDayText
import com.nothomealone.text.ResourceText
import com.nothomealone.ui.components.clockText
import kotlinx.datetime.daysUntil
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** The app as "The app on Pixel 8"; a browser as "Firefox on Windows", or whichever of the two it names. */
internal fun deviceName(session: OwnSession): ResourceText {
    if (session.app) {
        val phone = describeAppDevice(session.userAgent).device ?: return ResourceText.Single(Res.string.accounts_sessions_device_app)
        return ResourceText.Single(Res.string.accounts_settings_mobile_app_on_device, listOf(ResourceText.Plain(phone)))
    }
    val (browser, system) = describeDevice(session.userAgent)
    if (browser != null && system != null) {
        return ResourceText.Single(
            Res.string.accounts_sessions_device_browser_on_system,
            listOf(ResourceText.Plain(browser), ResourceText.Plain(system)),
        )
    }
    return (browser ?: system)?.let { ResourceText.Plain(it) } ?: ResourceText.Single(Res.string.accounts_sessions_device_unknown)
}

/** A phone for the app and handheld systems, a laptop or a screen for computers, and a question mark when nothing says. */
internal fun deviceIcon(session: OwnSession): DrawableResource {
    val system = describeDevice(session.userAgent).system
    return when {
        session.app || system in handheldSystems -> Res.drawable.ic_smartphone
        system == null -> Res.drawable.ic_circle_help
        session.sharedDevice -> Res.drawable.ic_monitor
        else -> Res.drawable.ic_laptop
    }
}

/**
 * When it was last used, for its row: "Used yesterday at 21:14", or "Used 14 December", which has its time too when
 * [exact]. A shared device says it is one.
 */
@Composable
internal fun deviceUsedText(
    session: OwnSession,
    clock: PhoneClock,
    exact: Boolean = false,
): String {
    val used = session.lastUsedAt.toLocalDateTime(clock.zone)
    val day = usedDayText(session.lastUsedAt, clock)
    val withTime = exact || used.date.daysUntil(clock.today) <= 1
    val moment = if (withTime) stringResource(Res.string.accounts_settings_mobile_day_at_time, day, clockText(used.time)) else day
    return if (session.sharedDevice) {
        stringResource(Res.string.accounts_settings_mobile_shared_device_used, moment)
    } else {
        stringResource(Res.string.accounts_settings_mobile_device_used, moment)
    }
}
