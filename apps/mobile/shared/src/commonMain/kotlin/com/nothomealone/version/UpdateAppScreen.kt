package com.nothomealone.version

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
import com.nothomealone.auth.ServerAddress
import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_download
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.mobile_sign_in_change_server
import com.nothomealone.resources.mobile_version_update_app_download
import com.nothomealone.resources.mobile_version_update_app_fdroid
import com.nothomealone.resources.mobile_version_update_app_lead
import com.nothomealone.resources.mobile_version_update_app_play_store
import com.nothomealone.resources.mobile_version_update_app_status
import com.nothomealone.resources.mobile_version_update_app_text
import com.nothomealone.resources.mobile_version_update_app_title
import com.nothomealone.resources.mobile_version_update_app_xcode
import com.nothomealone.shell.OwnViewModelStore
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.ScreenStatus
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/**
 * "Update the app", bound to the build: its button opens the store the app came from, or, on the direct APK
 * build, App updates over the whole screen, as it sits outside the shell (docs/mobile-app/decisions/0026).
 * [onLeaveApp] is system back, which closes the app. [question] is what "Change the server" asks first.
 */
@Composable
fun UpdateAppScreen(
    prompt: VersionPrompt.UpdateApp,
    onChangeServer: () -> Unit,
    onLeaveApp: () -> Unit,
    question: DockPanel? = null,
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
        onChangeServer = onChangeServer,
        onLeaveApp = onLeaveApp,
        question = question,
    )
}

/**
 * The server speaks only newer API versions than this app, or retired the one it uses. Nothing else can be reached: one
 * button for the build's [updateSource], another server, and system back, which calls [onLeaveApp].
 */
@Composable
fun UpdateAppContent(
    server: ServerAddress,
    appVersions: Versions,
    serverVersions: Versions?,
    updateSource: AppUpdateSource,
    onUpdate: () -> Unit,
    onChangeServer: () -> Unit,
    onLeaveApp: () -> Unit,
    modifier: Modifier = Modifier,
    question: DockPanel? = null,
) {
    VersionPromptLayout(
        title = stringResource(Res.string.mobile_version_update_app_title),
        status = ScreenStatus(stringResource(Res.string.mobile_version_update_app_status)),
        message =
            VersionPromptMessage(
                icon = Res.drawable.ic_download,
                title = stringResource(Res.string.mobile_version_update_app_lead),
                text = stringResource(Res.string.mobile_version_update_app_text),
            ),
        server = server,
        appVersions = appVersions,
        serverVersions = serverVersions,
        question = question,
        onLeaveApp = onLeaveApp,
        modifier = modifier,
    ) {
        DockButtonRow(
            text = stringResource(updateLabel(updateSource)),
            // App updates opens within the app; the stores and the repository open outside it.
            icon = if (updateSource == AppUpdateSource.Download) Res.drawable.ic_download else Res.drawable.ic_external_link,
            onClick = onUpdate,
            choices = listOf(DockChoice(stringResource(Res.string.mobile_sign_in_change_server), onChangeServer)),
        )
    }
}

/** The button's words for where this build updates from (docs/mobile-app/decisions/0011). */
private fun updateLabel(source: AppUpdateSource) =
    when (source) {
        AppUpdateSource.PlayStore -> Res.string.mobile_version_update_app_play_store
        AppUpdateSource.FDroid -> Res.string.mobile_version_update_app_fdroid
        AppUpdateSource.Download -> Res.string.mobile_version_update_app_download
        AppUpdateSource.Xcode -> Res.string.mobile_version_update_app_xcode
    }
