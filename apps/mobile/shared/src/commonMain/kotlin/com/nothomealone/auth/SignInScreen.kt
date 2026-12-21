package com.nothomealone.auth

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.brand_google
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_fingerprint_pattern
import com.nothomealone.resources.ic_globe
import com.nothomealone.resources.mobile_sign_in_change_server
import com.nothomealone.resources.mobile_sign_in_failed_text
import com.nothomealone.resources.mobile_sign_in_failed_title
import com.nothomealone.resources.mobile_sign_in_finishing_text
import com.nothomealone.resources.mobile_sign_in_finishing_title
import com.nothomealone.resources.mobile_sign_in_start_browser_hint
import com.nothomealone.resources.mobile_sign_in_start_change
import com.nothomealone.resources.mobile_sign_in_start_continue_with_google
import com.nothomealone.resources.mobile_sign_in_start_intro
import com.nothomealone.resources.mobile_sign_in_start_no_google_account
import com.nothomealone.resources.mobile_sign_in_start_open_browser
import com.nothomealone.resources.mobile_sign_in_start_passkey
import com.nothomealone.resources.mobile_sign_in_start_passkey_hand_off_cancel
import com.nothomealone.resources.mobile_sign_in_start_passkey_hand_off_continue
import com.nothomealone.resources.mobile_sign_in_start_passkey_hand_off_text
import com.nothomealone.resources.mobile_sign_in_start_passkey_hand_off_title
import com.nothomealone.resources.mobile_sign_in_start_passkey_in_browser
import com.nothomealone.resources.mobile_sign_in_start_release
import com.nothomealone.resources.mobile_sign_in_start_second_factor
import com.nothomealone.resources.mobile_sign_in_start_title
import com.nothomealone.resources.mobile_sign_in_try_again
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.SpinnerSize
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** Design 1.3 to 1.6's route: a server, but no session on it. */
@Serializable
data object SignInRoute

/** Design 1.3, 1.5 and 1.6, bound to its [SignInViewModel]. Design 1.4 is the browser's own tab. */
@Composable
fun SignInScreen(viewModel: SignInViewModel = koinViewModel()) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    // Null only for the moment before the model has read the session: the background shows.
    val current = state ?: return
    SignInContent(
        state = current,
        onSignIn = viewModel::onSignIn,
        onSignInWithPasskey = viewModel::onSignInWithPasskey,
        onSignInWithGoogle = viewModel::onSignInWithGoogle,
        onContinueInBrowser = viewModel::onContinueInBrowser,
        onCancelHandOff = viewModel::onCancelHandOff,
        onCancelFinishing = viewModel::onCancelFinishing,
        onChangeServer = viewModel::onChangeServer,
    )
}

/**
 * The sign-in on a confirmed server, by its [SignInUiState.step]: design 1.3 while ready (and while the
 * browser is open), 1.5 while the code is swapped, 1.6 when it failed. System back cancels 1.5 and
 * returns to design 1.1 from the others. When the passkey couldn't be used in the app, a dialog says the
 * sign-in goes on in the browser, which its Continue opens.
 */
@Composable
fun SignInContent(
    state: SignInUiState,
    onSignIn: () -> Unit,
    onSignInWithPasskey: () -> Unit,
    onSignInWithGoogle: () -> Unit,
    onContinueInBrowser: () -> Unit,
    onCancelHandOff: () -> Unit,
    onCancelFinishing: () -> Unit,
    onChangeServer: () -> Unit,
    modifier: Modifier = Modifier,
) {
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        onBackCompleted = if (state.step == SignInStep.Finishing) onCancelFinishing else onChangeServer,
    )
    when (state.step) {
        SignInStep.Ready -> SignInReady(state, onSignIn, onSignInWithPasskey, onSignInWithGoogle, onChangeServer, modifier)
        SignInStep.Finishing -> SignInFinishing(state.server, modifier)
        SignInStep.Failed -> SignInFailed(state.server, onSignIn, onChangeServer, modifier)
    }
    // The member is told before the browser opens; Cancel and Back leave them on 1.3, as a closed prompt does.
    Dialog(
        visible = state.passkeyHandOff,
        title = stringResource(Res.string.mobile_sign_in_start_passkey_hand_off_title),
        text = stringResource(Res.string.mobile_sign_in_start_passkey_hand_off_text),
        confirm = DialogAction(stringResource(Res.string.mobile_sign_in_start_passkey_hand_off_continue), onContinueInBrowser),
        dismiss = DialogAction(stringResource(Res.string.mobile_sign_in_start_passkey_hand_off_cancel), onCancelHandOff),
    )
}

/**
 * Design 1.3: the server's card with its release, "Sign in with a passkey" when the server trusts the app
 * with its passkeys, "Continue with Google" when the server offers it on this build, and the button that
 * opens the browser.
 */
@Composable
private fun SignInReady(
    state: SignInUiState,
    onSignIn: () -> Unit,
    onSignInWithPasskey: () -> Unit,
    onSignInWithGoogle: () -> Unit,
    onChangeServer: () -> Unit,
    modifier: Modifier,
) {
    LogoScreen(
        modifier = modifier,
        actions = {
            if (state.passkeySignIn) {
                Button(
                    text = stringResource(Res.string.mobile_sign_in_start_passkey),
                    onClick = onSignInWithPasskey,
                    variant = ButtonVariant.Secondary,
                    leadingIcon = Res.drawable.ic_fingerprint_pattern,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            if (state.googleAccountSignIn) {
                Button(
                    text = stringResource(Res.string.mobile_sign_in_start_continue_with_google),
                    onClick = onSignInWithGoogle,
                    variant = ButtonVariant.Secondary,
                    leadingLogo = Res.drawable.brand_google,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Button(
                text = stringResource(Res.string.mobile_sign_in_start_open_browser),
                onClick = onSignIn,
                variant = ButtonVariant.Accent,
                trailingIcon = Res.drawable.ic_external_link,
                modifier = Modifier.fillMaxWidth(),
            )
            Text(
                text = stringResource(Res.string.mobile_sign_in_start_browser_hint),
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.mutedForeground,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
        },
    ) {
        Column(
            modifier = Modifier.padding(top = NhaSpacing.space6),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space6),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                Text(
                    text = stringResource(Res.string.mobile_sign_in_start_title),
                    style = NhaTheme.typography.pageTitle,
                    color = NhaTheme.colors.foreground,
                    modifier = Modifier.semantics { heading() },
                )
                Text(
                    text = stringResource(Res.string.mobile_sign_in_start_intro),
                    style = NhaTheme.typography.body,
                    color = NhaTheme.colors.mutedForeground,
                )
            }
            ServerCard(state = state, onChangeServer = onChangeServer)
            when (state.notice) {
                SignInNotice.PasskeyInBrowser -> {
                    Alert(text = stringResource(Res.string.mobile_sign_in_start_passkey_in_browser), modifier = Modifier.fillMaxWidth())
                }

                SignInNotice.SecondFactorRequired -> {
                    Alert(text = stringResource(Res.string.mobile_sign_in_start_second_factor), modifier = Modifier.fillMaxWidth())
                }

                SignInNotice.NoGoogleAccount -> {
                    Alert(
                        text = stringResource(Res.string.mobile_sign_in_start_no_google_account),
                        variant = AlertVariant.Warning,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                null -> {}
            }
        }
    }
}

/** The server's address and release, with "Change" at its end. */
@Composable
private fun ServerCard(
    state: SignInUiState,
    onChangeServer: () -> Unit,
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = NhaSpacing.space18)
                    .padding(start = NhaSpacing.space4, end = NhaSpacing.space2, top = NhaSpacing.space2, bottom = NhaSpacing.space2),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconTile()
            // The address and release are read as one item; "Change" is its own button.
            Column(modifier = Modifier.weight(1f).semantics(mergeDescendants = true) {}) {
                Text(
                    text = state.server.host,
                    style = NhaTheme.typography.body,
                    color = NhaTheme.colors.foreground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (state.release != null) {
                    Text(
                        text = stringResource(Res.string.mobile_sign_in_start_release, state.release),
                        style = NhaTheme.typography.bodySm,
                        color = NhaTheme.colors.mutedForeground,
                    )
                }
            }
            Button(
                text = stringResource(Res.string.mobile_sign_in_start_change),
                onClick = onChangeServer,
                variant = ButtonVariant.Ghost,
            )
        }
    }
}

/** The globe in a small muted tile, as the design's server card leads with. */
@Composable
private fun IconTile() {
    Box(
        modifier =
            Modifier
                .size(NhaSpacing.controlMd)
                .background(NhaTheme.colors.muted, RoundedCornerShape(NhaRadius.md)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon = Res.drawable.ic_globe, contentDescription = null, size = NhaSpacing.space5)
    }
}

/** Design 1.5: the code came back and is being swapped for the token. */
@Composable
private fun SignInFinishing(
    server: ServerAddress,
    modifier: Modifier,
) {
    LogoScreen(modifier = modifier) {
        Column(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = FinishingTop)
                    .semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            Spinner(size = SpinnerSize.Large, contentDescription = null)
            Text(
                text = stringResource(Res.string.mobile_sign_in_finishing_title),
                style = NhaTheme.typography.sectionTitle,
                color = NhaTheme.colors.foreground,
                textAlign = TextAlign.Center,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                text = stringResource(Res.string.mobile_sign_in_finishing_text, server.host),
                style = NhaTheme.typography.body,
                color = NhaTheme.colors.mutedForeground,
                textAlign = TextAlign.Center,
            )
        }
    }
}

/** Design 1.6: the same words whatever went wrong, as the next step is the same. */
@Composable
private fun SignInFailed(
    server: ServerAddress,
    onSignIn: () -> Unit,
    onChangeServer: () -> Unit,
    modifier: Modifier,
) {
    LogoScreen(
        modifier = modifier,
        actions = {
            Button(
                text = stringResource(Res.string.mobile_sign_in_try_again),
                onClick = onSignIn,
                modifier = Modifier.fillMaxWidth(),
            )
            Button(
                text = stringResource(Res.string.mobile_sign_in_change_server),
                onClick = onChangeServer,
                variant = ButtonVariant.Ghost,
                modifier = Modifier.fillMaxWidth(),
            )
        },
    ) {
        EmptyState(
            icon = Res.drawable.ic_circle_alert,
            title = stringResource(Res.string.mobile_sign_in_failed_title),
            text = stringResource(Res.string.mobile_sign_in_failed_text),
            modifier = Modifier.fillMaxWidth().padding(top = NhaSpacing.space10),
            action = {
                Text(text = server.host, style = NhaTheme.typography.mono, color = NhaTheme.colors.subtleForeground)
            },
        )
    }
}

/** Design 1.5 leaves this much room between the logo and the spinner. */
private val FinishingTop = NhaSpacing.space24 + NhaSpacing.space12
