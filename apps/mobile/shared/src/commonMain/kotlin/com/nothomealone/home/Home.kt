package com.nothomealone.home

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_app_name
import com.nothomealone.resources.mobile_catalogue_open
import com.nothomealone.resources.mobile_home_sign_out
import com.nothomealone.resources.mobile_home_signed_in_as
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/** The first screen's route. */
@Serializable
data object Home

/**
 * A placeholder until the first module's screens arrive, bound to the session: who is signed in, and
 * "Sign out". [onOpenComponentCatalogue] is set in the debug build only.
 */
@Composable
fun HomeScreen(
    onOpenComponentCatalogue: (() -> Unit)? = null,
    authRepository: AuthRepository = koinInject(),
) {
    val session by authRepository.session.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    HomeContent(
        displayName = (session as? SessionState.SignedIn)?.member?.displayName.orEmpty(),
        onSignOut = { scope.launch { authRepository.signOut() } },
        onOpenComponentCatalogue = onOpenComponentCatalogue,
    )
}

/** The placeholder: "Signed in as [displayName]", "Sign out", and the catalogue's button when set. */
@Composable
fun HomeContent(
    displayName: String,
    onSignOut: () -> Unit,
    onOpenComponentCatalogue: (() -> Unit)? = null,
) {
    Column(
        modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background).safeDrawingPadding(),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(text = stringResource(Res.string.common_app_name), style = NhaTheme.typography.pageTitle)
        Text(
            text = stringResource(Res.string.mobile_home_signed_in_as, displayName),
            style = NhaTheme.typography.body,
            color = NhaTheme.colors.mutedForeground,
        )
        Button(text = stringResource(Res.string.mobile_home_sign_out), onClick = onSignOut)
        if (onOpenComponentCatalogue != null) {
            Button(
                text = stringResource(Res.string.mobile_catalogue_open),
                onClick = onOpenComponentCatalogue,
                variant = ButtonVariant.Secondary,
            )
        }
    }
}
