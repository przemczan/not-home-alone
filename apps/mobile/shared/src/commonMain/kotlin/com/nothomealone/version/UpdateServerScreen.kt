package com.nothomealone.version

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.LogoScreen
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_server
import com.nothomealone.resources.mobile_sign_in_change_server
import com.nothomealone.resources.mobile_sign_in_try_again
import com.nothomealone.resources.mobile_version_update_server_open_updates
import com.nothomealone.resources.mobile_version_update_server_text
import com.nothomealone.resources.mobile_version_update_server_title
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/** The web's Settings › Updates, which an admin opens from design 12.2 (docs/mobile-app/decisions/0018). */
fun ServerAddress.updatesPage(): String = "$origin/settings/updates"

/**
 * Design 12.2, bound to the session and the version gate. "Change server" signs out of this server
 * first when signed in, so its token doesn't outlive the change. [onLeaveApp] is system back.
 */
@Composable
fun UpdateServerScreen(
    prompt: VersionPrompt.UpdateServer,
    onLeaveApp: () -> Unit,
    appInfo: AppInfo = koinInject(),
    browserLauncher: BrowserLauncher = koinInject(),
    authRepository: AuthRepository = koinInject(),
    versionGate: VersionGate = koinInject(),
) {
    val session by authRepository.session.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    // Known only from the profile kept while signed in; before anyone signed in the button isn't shown.
    val isAdmin = (session as? SessionState.SignedIn)?.member?.isAdmin == true
    UpdateServerContent(
        server = prompt.server,
        appVersions = appInfo.versions(),
        serverVersions = prompt.serverMeta.versions(),
        onTryAgain = { scope.launch { versionGate.check(prompt.server) } },
        onOpenUpdates = if (isAdmin) ({ browserLauncher.openInTab(prompt.server.updatesPage()) }) else null,
        onChangeServer = {
            scope.launch {
                if (authRepository.session.value is SessionState.SignedIn) authRepository.signOut()
                authRepository.changeServer()
                versionGate.forget()
            }
        },
        onLeaveApp = onLeaveApp,
    )
}

/**
 * Design 12.2: the server speaks only API versions this app no longer does, so whoever runs it must
 * update it. [onOpenUpdates] is set for an admin only; system back calls [onLeaveApp].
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
) {
    NavigationEventHandler(state = rememberNavigationEventState(NavigationEventInfo.None), onBackCompleted = onLeaveApp)
    LogoScreen(
        modifier = modifier,
        actions = {
            Button(
                text = stringResource(Res.string.mobile_sign_in_try_again),
                onClick = onTryAgain,
                modifier = Modifier.fillMaxWidth(),
            )
            if (onOpenUpdates != null) {
                Button(
                    text = stringResource(Res.string.mobile_version_update_server_open_updates),
                    onClick = onOpenUpdates,
                    variant = ButtonVariant.Secondary,
                    trailingIcon = Res.drawable.ic_external_link,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Button(
                text = stringResource(Res.string.mobile_sign_in_change_server),
                onClick = onChangeServer,
                variant = ButtonVariant.Ghost,
                modifier = Modifier.fillMaxWidth(),
            )
        },
    ) {
        EmptyState(
            icon = Res.drawable.ic_server,
            title = stringResource(Res.string.mobile_version_update_server_title),
            text = stringResource(Res.string.mobile_version_update_server_text, server.host),
            modifier = Modifier.fillMaxWidth(),
        )
        VersionsCard(app = appVersions, server = serverVersions, modifier = Modifier.padding(top = NhaSpacing.space2))
    }
}
