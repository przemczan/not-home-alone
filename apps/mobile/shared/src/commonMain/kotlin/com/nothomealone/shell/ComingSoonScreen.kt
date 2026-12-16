package com.nothomealone.shell

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.mobile_shell_coming_soon_open_on_web
import com.nothomealone.resources.mobile_shell_coming_soon_text
import com.nothomealone.resources.mobile_shell_coming_soon_title
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/**
 * What a screen the app doesn't have yet shows: "Coming to the app" and "Open on the web", which opens
 * [webPath] on the member's server. As a [tabRoot] it has the tab root's top bar; pushed, a back arrow.
 */
@Composable
fun ComingSoonScreen(
    title: String,
    icon: DrawableResource,
    webPath: String,
    navigator: ShellNavigator,
    tabRoot: Boolean,
    authRepository: AuthRepository = koinInject(),
    browserLauncher: BrowserLauncher = koinInject(),
) {
    val session by authRepository.session.collectAsStateWithLifecycle()
    val origin = (session as? SessionState.SignedIn)?.server?.origin
    Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        if (tabRoot) {
            TabRootTopBar(title = title)
        } else {
            TopBar(title = title, navigation = { TopBarBackButton(onClick = navigator::back) }, modifier = Modifier.fillMaxWidth())
        }
        Column(
            modifier =
                Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .then(if (tabRoot) Modifier else Modifier.windowInsetsPadding(WindowInsets.navigationBars)),
        ) {
            EmptyState(
                icon = icon,
                title = stringResource(Res.string.mobile_shell_coming_soon_title),
                text = stringResource(Res.string.mobile_shell_coming_soon_text, title),
                modifier = Modifier.fillMaxWidth(),
                action =
                    origin?.let {
                        {
                            Button(
                                text = stringResource(Res.string.mobile_shell_coming_soon_open_on_web),
                                onClick = { browserLauncher.openInTab(origin + webPath) },
                                variant = ButtonVariant.Secondary,
                                trailingIcon = Res.drawable.ic_external_link,
                            )
                        }
                    },
            )
        }
    }
}
