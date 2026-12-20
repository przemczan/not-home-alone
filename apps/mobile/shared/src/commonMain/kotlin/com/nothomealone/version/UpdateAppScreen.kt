package com.nothomealone.version

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.appupdate.AppUpdatesScreen
import com.nothomealone.auth.LogoScreen
import com.nothomealone.auth.ServerAddress
import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_download
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.mobile_version_update_app_download
import com.nothomealone.resources.mobile_version_update_app_fdroid
import com.nothomealone.resources.mobile_version_update_app_play_store
import com.nothomealone.resources.mobile_version_update_app_text
import com.nothomealone.resources.mobile_version_update_app_title
import com.nothomealone.shell.OwnViewModelStore
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.theme.NhaSpacing
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/**
 * Design 12.1, bound to the build: its button opens the store the app came from, or, on the direct APK
 * build, App updates over the whole screen, as 12.1 sits outside the shell (docs/mobile-app/decisions/0026).
 * [onLeaveApp] is system back, which closes the app.
 */
@Composable
fun UpdateAppScreen(
    prompt: VersionPrompt.UpdateApp,
    onLeaveApp: () -> Unit,
    appInfo: AppInfo = koinInject(),
    browserLauncher: BrowserLauncher = koinInject(),
) {
    var showingAppUpdates by rememberSaveable { mutableStateOf(false) }
    if (showingAppUpdates) {
        val closeAppUpdates = { showingAppUpdates = false }
        NavigationEventHandler(state = rememberNavigationEventState(NavigationEventInfo.None), onBackCompleted = closeAppUpdates)
        OwnViewModelStore { AppUpdatesScreen(onBack = closeAppUpdates) }
        return
    }
    UpdateAppContent(
        server = prompt.server,
        appVersions = appInfo.versions(),
        serverVersions = prompt.serverMeta?.versions(),
        updateSource = AppUpdateSource.of(appInfo),
        onUpdate = {
            if (appInfo.updatesInApp()) showingAppUpdates = true else browserLauncher.openExternally(appInfo.updatePage())
        },
        onLeaveApp = onLeaveApp,
    )
}

/**
 * Design 12.1: the server speaks only newer API versions than this app, or retired the one it uses.
 * Nothing else can be reached: one button for the build's [updateSource], and system back calls
 * [onLeaveApp].
 */
@Composable
fun UpdateAppContent(
    server: ServerAddress,
    appVersions: Versions,
    serverVersions: Versions?,
    updateSource: AppUpdateSource,
    onUpdate: () -> Unit,
    onLeaveApp: () -> Unit,
    modifier: Modifier = Modifier,
) {
    NavigationEventHandler(state = rememberNavigationEventState(NavigationEventInfo.None), onBackCompleted = onLeaveApp)
    LogoScreen(
        modifier = modifier,
        actions = {
            Button(
                text = stringResource(updateLabel(updateSource)),
                onClick = onUpdate,
                // App updates opens within the app; the stores open outside it.
                trailingIcon = Res.drawable.ic_external_link.takeUnless { updateSource == AppUpdateSource.Download },
                modifier = Modifier.fillMaxWidth(),
            )
        },
    ) {
        EmptyState(
            icon = Res.drawable.ic_download,
            title = stringResource(Res.string.mobile_version_update_app_title),
            text = stringResource(Res.string.mobile_version_update_app_text, server.host),
            modifier = Modifier.fillMaxWidth().padding(top = NhaSpacing.space4),
        )
        VersionsCard(app = appVersions, server = serverVersions, modifier = Modifier.padding(top = NhaSpacing.space2))
    }
}

/** The button's words for where this build updates from (docs/mobile-app/decisions/0011). */
private fun updateLabel(source: AppUpdateSource) =
    when (source) {
        AppUpdateSource.PlayStore -> Res.string.mobile_version_update_app_play_store
        AppUpdateSource.FDroid -> Res.string.mobile_version_update_app_fdroid
        AppUpdateSource.Download -> Res.string.mobile_version_update_app_download
    }
