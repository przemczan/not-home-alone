package com.nothomealone.version

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_download
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.mobile_newer_app_date
import com.nothomealone.resources.mobile_newer_app_dismiss
import com.nothomealone.resources.mobile_newer_app_text
import com.nothomealone.resources.mobile_newer_app_update
import com.nothomealone.resources.mobile_newer_app_update_by
import com.nothomealone.states.NoticeBanner
import com.nothomealone.states.NoticeTone
import com.nothomealone.today.monthName
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.IconButton
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import kotlin.time.Clock
import kotlin.time.Instant

/** That a newer app is out, as the member is told now: what it says, and what Update and Dismiss do. */
class NewerAppNoticeState(
    val banner: NewerAppBanner,
    val onUpdate: () -> Unit,
    val onDismiss: () -> Unit,
)

/**
 * Design 12.3, while the API's answers say this app's API version is deprecated
 * (docs/mobile-app/decisions/0018); null otherwise. Update opens the store as 12.1 does, or [onOpenAppUpdates] on
 * the direct APK build (docs/mobile-app/decisions/0026); Dismiss hides it for this app version, until the last 30
 * days before the sunset.
 */
@Composable
fun newerAppNotice(
    onOpenAppUpdates: () -> Unit,
    apiDeprecation: ApiDeprecation = koinInject(),
    devicePreferences: DevicePreferences = koinInject(),
    appInfo: AppInfo = koinInject(),
    browserLauncher: BrowserLauncher = koinInject(),
    clock: Clock = koinInject(),
): NewerAppNoticeState? {
    val notice by apiDeprecation.notice.collectAsStateWithLifecycle()
    // Hidden until read, so a hidden notice doesn't flash at start.
    val hiddenFor by devicePreferences.newerAppBannerHiddenFor.collectAsStateWithLifecycle(appInfo.versionName)
    val scope = rememberCoroutineScope()
    val banner = newerAppBanner(notice, clock.now(), appInfo.versionName, hiddenFor) ?: return null
    return NewerAppNoticeState(
        banner = banner,
        onUpdate = {
            if (appInfo.updatesInApp()) onOpenAppUpdates() else browserLauncher.openExternally(appInfo.updatePage())
        },
        onDismiss = { scope.launch { devicePreferences.hideNewerAppBanner(appInfo.versionName) } },
    )
}

/** The [newerAppNotice] under the top bar of a main screen not yet moved to the new design. */
@Composable
fun NewerAppBannerSlot(onOpenAppUpdates: () -> Unit) {
    val notice = newerAppNotice(onOpenAppUpdates) ?: return
    NewerAppNotice(banner = notice.banner, onUpdate = notice.onUpdate, onDismiss = notice.onDismiss)
}

/** What the notice says: that a newer app is out, or by when to update to it. */
@Composable
fun newerAppText(
    banner: NewerAppBanner,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
): String =
    when (banner) {
        NewerAppBanner.Available -> stringResource(Res.string.mobile_newer_app_text)
        is NewerAppBanner.UpdateBy -> stringResource(Res.string.mobile_newer_app_update_by, sunsetDate(banner.sunset, timeZone))
    }

/** The banner of [banner]'s form: [onDismiss] is offered only while it can be hidden. */
@Composable
fun NewerAppNotice(
    banner: NewerAppBanner,
    onUpdate: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    val text = newerAppText(banner, timeZone)
    NoticeBanner(icon = Res.drawable.ic_download, text = text, tone = NoticeTone.Info, modifier = modifier) {
        Button(text = stringResource(Res.string.mobile_newer_app_update), onClick = onUpdate, variant = ButtonVariant.Ghost)
        if (banner == NewerAppBanner.Available) {
            IconButton(
                icon = Res.drawable.ic_x,
                contentDescription = stringResource(Res.string.mobile_newer_app_dismiss),
                onClick = onDismiss,
            )
        }
    }
}

/** The sunset's day, as "15 January 2027". */
@Composable
private fun sunsetDate(
    sunset: Instant,
    timeZone: TimeZone,
): String {
    val date = sunset.toLocalDateTime(timeZone).date
    return stringResource(
        Res.string.mobile_newer_app_date,
        date.day.toString(),
        stringResource(monthName(date.month)),
        date.year.toString(),
    )
}
