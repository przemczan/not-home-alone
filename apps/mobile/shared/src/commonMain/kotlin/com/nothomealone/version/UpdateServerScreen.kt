package com.nothomealone.version

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_server
import com.nothomealone.resources.mobile_sign_in_change_server
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.resources.mobile_version_update_server_checking
import com.nothomealone.resources.mobile_version_update_server_lead
import com.nothomealone.resources.mobile_version_update_server_open_updates
import com.nothomealone.resources.mobile_version_update_server_status
import com.nothomealone.resources.mobile_version_update_server_text
import com.nothomealone.resources.mobile_version_update_server_title
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.StatusDot
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/** The web's Settings › Updates, which an admin opens from "Update the server" (docs/mobile-app/decisions/0018). */
fun ServerAddress.updatesPage(): String = "$origin/settings/updates"

/**
 * "Update the server", bound to the session and the version gate. [onLeaveApp] is system back. [question] is what "Change
 * the server" asks first.
 */
@Composable
fun UpdateServerScreen(
    prompt: VersionPrompt.UpdateServer,
    onChangeServer: () -> Unit,
    onLeaveApp: () -> Unit,
    question: DockPanel? = null,
    appInfo: AppInfo = koinInject(),
    browserLauncher: BrowserLauncher = koinInject(),
    authRepository: AuthRepository = koinInject(),
    versionGate: VersionGate = koinInject(),
) {
    val session by authRepository.session.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var checking by remember { mutableStateOf(false) }
    // Known only from the profile kept while signed in; before anyone signed in the button isn't shown.
    val isAdmin = (session as? SessionState.SignedIn)?.member?.isAdmin == true
    UpdateServerContent(
        server = prompt.server,
        appVersions = appInfo.versions(),
        serverVersions = prompt.serverMeta.versions(),
        checking = checking,
        onTryAgain = {
            scope.launch {
                checking = true
                try {
                    versionGate.check(prompt.server)
                } finally {
                    checking = false
                }
            }
        },
        onOpenUpdates = if (isAdmin) ({ browserLauncher.openInTab(prompt.server.updatesPage()) }) else null,
        onChangeServer = onChangeServer,
        onLeaveApp = onLeaveApp,
        question = question,
    )
}

/**
 * The server speaks only API versions this app no longer does, so whoever runs it must update it. [onOpenUpdates] is set
 * for an admin only; system back calls [onLeaveApp].
 */
@Composable
fun UpdateServerContent(
    server: ServerAddress,
    appVersions: Versions,
    serverVersions: Versions,
    onTryAgain: () -> Unit,
    onOpenUpdates: (() -> Unit)?,
    onChangeServer: () -> Unit,
    onLeaveApp: () -> Unit,
    modifier: Modifier = Modifier,
    checking: Boolean = false,
    question: DockPanel? = null,
) {
    VersionPromptLayout(
        title = stringResource(Res.string.mobile_version_update_server_title),
        status =
            if (checking) {
                ScreenStatus(stringResource(Res.string.mobile_version_update_server_checking), StatusDot.Live)
            } else {
                ScreenStatus(stringResource(Res.string.mobile_version_update_server_status))
            },
        message =
            VersionPromptMessage(
                icon = Res.drawable.ic_server,
                title = stringResource(Res.string.mobile_version_update_server_lead),
                text = stringResource(Res.string.mobile_version_update_server_text),
            ),
        server = server,
        appVersions = appVersions,
        serverVersions = serverVersions,
        question = question,
        onLeaveApp = onLeaveApp,
        modifier = modifier,
    ) {
        DockButtonRow(
            text = stringResource(Res.string.mobile_states_try_again),
            icon = Res.drawable.ic_refresh_cw,
            onClick = onTryAgain,
            busy = checking,
            choices =
                listOfNotNull(
                    onOpenUpdates?.let { DockChoice(stringResource(Res.string.mobile_version_update_server_open_updates), it) },
                    DockChoice(stringResource(Res.string.mobile_sign_in_change_server), onChangeServer),
                ),
        )
    }
}
