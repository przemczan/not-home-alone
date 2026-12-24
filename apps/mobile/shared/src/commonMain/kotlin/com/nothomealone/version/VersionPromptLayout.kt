package com.nothomealone.version

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.auth.ServerAddress
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_versions
import com.nothomealone.resources.ic_server
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.resources.mobile_version_api
import com.nothomealone.resources.mobile_version_server
import com.nothomealone.resources.mobile_version_server_api
import com.nothomealone.resources.mobile_version_this_app
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.EmptyMessage
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SettingRow
import com.nothomealone.ui.theme.NhaSpacing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** What a version prompt says has to be done. */
internal class VersionPromptMessage(
    val icon: DrawableResource,
    val title: String,
    val text: String,
)

/**
 * A screen that stops the app when it and the [server] share no API version: its [message], then both sides' release and
 * API version, the server's left out while no check has answered. System back calls [onLeaveApp].
 */
@Composable
internal fun VersionPromptLayout(
    title: String,
    status: ScreenStatus,
    message: VersionPromptMessage,
    server: ServerAddress,
    appVersions: Versions,
    serverVersions: Versions?,
    question: DockPanel?,
    onLeaveApp: () -> Unit,
    modifier: Modifier = Modifier,
    row: @Composable () -> Unit,
) {
    NavigationEventHandler(state = rememberNavigationEventState(NavigationEventInfo.None), onBackCompleted = onLeaveApp)
    ScreenLayout(
        title = title,
        status = status,
        dock = { dock -> Dock(state = dock, panel = question, row = row) },
        modifier = modifier,
    ) { padding ->
        Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
            EmptyMessage(icon = message.icon, title = message.title, text = message.text, roomAbove = NhaSpacing.space10)
            SectionTitle(stringResource(Res.string.accounts_settings_mobile_versions))
            SettingRow(
                text = stringResource(Res.string.mobile_version_this_app),
                icon = Res.drawable.ic_smartphone,
                supporting = stringResource(Res.string.mobile_version_api, appVersions.apiVersion),
                value = appVersions.release,
            )
            if (serverVersions != null) {
                SettingRow(
                    text = stringResource(Res.string.mobile_version_server),
                    icon = Res.drawable.ic_server,
                    supporting = stringResource(Res.string.mobile_version_server_api, server.host, serverVersions.apiVersion),
                    value = serverVersions.release,
                )
            }
        }
    }
}
