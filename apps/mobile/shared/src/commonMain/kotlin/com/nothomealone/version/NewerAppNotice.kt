package com.nothomealone.version

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_download
import com.nothomealone.resources.mobile_dates_day_month
import com.nothomealone.resources.mobile_newer_app_update_by
import com.nothomealone.today.monthName
import com.nothomealone.ui.components.DockNextStep
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import kotlin.time.Clock

/** That a newer app is out, as the member is told now: what it says, and what Update and Dismiss do. */
class NewerAppNoticeState(
    val banner: NewerAppBanner,
    val onUpdate: () -> Unit,
    val onDismiss: () -> Unit,
)

/**
 * What Today shows while the API's answers say this app's API version is deprecated
 * (docs/mobile-app/decisions/0018); null otherwise. Update opens the store as "Update the app" does, or
 * [onOpenAppUpdates] on the direct APK build (docs/mobile-app/decisions/0026); Dismiss hides it for this app version, until the last 30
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

/** The next step above Today's dock in the last days before this app stops working: "Update by 15 January". */
@Composable
internal fun updateByStep(
    notice: NewerAppNoticeState,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
): DockNextStep? {
    val sunset = (notice.banner as? NewerAppBanner.UpdateBy)?.sunset ?: return null
    val date = sunset.toLocalDateTime(timeZone).date
    val day = stringResource(Res.string.mobile_dates_day_month, date.day.toString(), stringResource(monthName(date.month)))
    return DockNextStep(stringResource(Res.string.mobile_newer_app_update_by, day), Res.drawable.ic_download, notice.onUpdate)
}
