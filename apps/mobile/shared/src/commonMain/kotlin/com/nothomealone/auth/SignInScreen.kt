package com.nothomealone.auth

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.luminance
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_fingerprint_pattern
import com.nothomealone.resources.ic_log_in
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_server
import com.nothomealone.resources.logo_mark_dark
import com.nothomealone.resources.logo_mark_light
import com.nothomealone.resources.mobile_sign_in_change_server
import com.nothomealone.resources.mobile_sign_in_failed_status
import com.nothomealone.resources.mobile_sign_in_failed_text
import com.nothomealone.resources.mobile_sign_in_failed_title
import com.nothomealone.resources.mobile_sign_in_finishing_field
import com.nothomealone.resources.mobile_sign_in_finishing_get_step
import com.nothomealone.resources.mobile_sign_in_finishing_getting
import com.nothomealone.resources.mobile_sign_in_finishing_link_step
import com.nothomealone.resources.mobile_sign_in_finishing_linking
import com.nothomealone.resources.mobile_sign_in_finishing_sign_in_step
import com.nothomealone.resources.mobile_sign_in_finishing_signing_in
import com.nothomealone.resources.mobile_sign_in_start_continue_with_google
import com.nothomealone.resources.mobile_sign_in_start_finish_in_browser
import com.nothomealone.resources.mobile_sign_in_start_intro
import com.nothomealone.resources.mobile_sign_in_start_no_google_account_text
import com.nothomealone.resources.mobile_sign_in_start_no_google_account_title
import com.nothomealone.resources.mobile_sign_in_start_open_browser
import com.nothomealone.resources.mobile_sign_in_start_passkey
import com.nothomealone.resources.mobile_sign_in_start_passkey_hand_off_continue
import com.nothomealone.resources.mobile_sign_in_start_passkey_hand_off_text
import com.nothomealone.resources.mobile_sign_in_start_passkey_hand_off_title
import com.nothomealone.resources.mobile_sign_in_start_passkey_in_browser
import com.nothomealone.resources.mobile_sign_in_start_second_factor
import com.nothomealone.resources.mobile_sign_in_start_tap_to_change
import com.nothomealone.resources.mobile_sign_in_start_title
import com.nothomealone.resources.mobile_sign_in_start_use_password
import com.nothomealone.resources.mobile_sign_in_start_welcome
import com.nothomealone.resources.mobile_sign_in_start_welcome_back
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.ui.components.CalloutRow
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockState
import com.nothomealone.ui.components.DockWorkingRow
import com.nothomealone.ui.components.EmptyMessage
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SettingRow
import com.nothomealone.ui.components.StatusDot
import com.nothomealone.ui.components.WorkStepRow
import com.nothomealone.ui.components.WorkStepState
import com.nothomealone.ui.components.questionPanel
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.painterResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** The sign-in screen's route: a server, but no session on it. */
@Serializable
data object SignInRoute

/** The sign-in screen, bound to its [SignInViewModel]. The browser's own tab does the rest. */
@Composable
fun SignInScreen(viewModel: SignInViewModel = koinViewModel()) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    // Null only for the moment before the model has read the session: the background shows.
    val current = state ?: return
    SignInContent(
        state = current,
        actions =
            SignInActions(
                onSignIn = viewModel::onSignIn,
                onSignInWithPasskey = viewModel::onSignInWithPasskey,
                onSignInWithGoogle = viewModel::onSignInWithGoogle,
                onContinueInBrowser = viewModel::onContinueInBrowser,
                onCancelHandOff = viewModel::onCancelHandOff,
                onCancelFinishing = viewModel::onCancelFinishing,
                onChangeServer = viewModel::onChangeServer,
            ),
    )
}

/** What the sign-in's controls do: [SignInScreen] wires them; tests pass only those they follow. */
class SignInActions(
    /** Opens the sign-in page in the browser. */
    val onSignIn: () -> Unit = {},
    val onSignInWithPasskey: () -> Unit = {},
    val onSignInWithGoogle: () -> Unit = {},
    val onContinueInBrowser: () -> Unit = {},
    val onCancelHandOff: () -> Unit = {},
    val onCancelFinishing: () -> Unit = {},
    val onChangeServer: () -> Unit = {},
)

/**
 * The sign-in on a confirmed server, by its [SignInUiState.step]: the ways to sign in while ready (and while the browser
 * is open), what the app does by itself while it finishes, and what to do when it failed. System back stops the finishing
 * and returns to the server's address from the others.
 */
@Composable
fun SignInContent(
    state: SignInUiState,
    actions: SignInActions,
    modifier: Modifier = Modifier,
) {
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        onBackCompleted = if (state.step == SignInStep.Finishing) actions.onCancelFinishing else actions.onChangeServer,
    )
    ScreenLayout(
        title = stringResource(Res.string.mobile_sign_in_start_title),
        status = statusOf(state),
        dock = { dock -> SignInDock(dock, state, actions) },
        modifier = modifier,
    ) { padding ->
        when (state.step) {
            SignInStep.Failed -> {
                ScreenMessage(
                    icon = Res.drawable.ic_log_in,
                    title = stringResource(Res.string.mobile_sign_in_failed_title),
                    text = stringResource(Res.string.mobile_sign_in_failed_text),
                    padding = padding,
                )
            }

            else -> {
                Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
                    if (state.step == SignInStep.Finishing) FinishingSteps(state) else Welcome(state, actions.onChangeServer)
                }
            }
        }
    }
}

@Composable
private fun statusOf(state: SignInUiState): ScreenStatus =
    when (state.step) {
        SignInStep.Ready -> ScreenStatus(state.server.host)
        SignInStep.Finishing -> ScreenStatus(stringResource(state.work.status), StatusDot.Live)
        SignInStep.Failed -> ScreenStatus(stringResource(Res.string.mobile_sign_in_failed_status), StatusDot.Warning)
    }

@Composable
private fun SignInDock(
    dock: DockState,
    state: SignInUiState,
    actions: SignInActions,
) {
    // The member is told before the browser opens; the cross and Back leave them where they were.
    Dock(state = dock, panel = if (state.passkeyHandOff) handOffPanel(actions) else null) {
        when (state.step) {
            SignInStep.Ready -> {
                WaysToSignIn(state, actions)
            }

            SignInStep.Finishing -> {
                DockWorkingRow(
                    text = stringResource(Res.string.mobile_sign_in_finishing_field),
                    onStop = actions.onCancelFinishing,
                )
            }

            SignInStep.Failed -> {
                DockButtonRow(
                    text = stringResource(Res.string.mobile_states_try_again),
                    icon = Res.drawable.ic_refresh_cw,
                    onClick = actions.onSignIn,
                    choices = listOf(DockChoice(stringResource(Res.string.mobile_sign_in_change_server), actions.onChangeServer)),
                )
            }
        }
    }
}

/** A passkey is the main way where the server trusts the app with it, else the browser, which every server has. */
@Composable
private fun WaysToSignIn(
    state: SignInUiState,
    actions: SignInActions,
) {
    val google =
        DockChoice(stringResource(Res.string.mobile_sign_in_start_continue_with_google), actions.onSignInWithGoogle)
            .takeIf { state.googleAccountSignIn }
    if (state.passkeySignIn) {
        DockButtonRow(
            text = stringResource(Res.string.mobile_sign_in_start_passkey),
            icon = Res.drawable.ic_fingerprint_pattern,
            onClick = actions.onSignInWithPasskey,
            choices = listOfNotNull(google, DockChoice(stringResource(Res.string.mobile_sign_in_start_use_password), actions.onSignIn)),
        )
    } else {
        DockButtonRow(
            text = stringResource(Res.string.mobile_sign_in_start_open_browser),
            icon = Res.drawable.ic_external_link,
            onClick = actions.onSignIn,
            choices = listOfNotNull(google),
        )
    }
}

@Composable
private fun handOffPanel(actions: SignInActions): DockPanel =
    questionPanel(
        key = "passkey-hand-off",
        title = stringResource(Res.string.mobile_sign_in_start_passkey_hand_off_title),
        text = stringResource(Res.string.mobile_sign_in_start_passkey_hand_off_text),
        act = stringResource(Res.string.mobile_sign_in_start_passkey_hand_off_continue),
        onAct = actions.onContinueInBrowser,
        onClose = actions.onCancelHandOff,
        destructive = false,
    )

/** What happened to the last try, the app's logo and a welcome, then the server with its release, which a tap changes. */
@Composable
private fun Welcome(
    state: SignInUiState,
    onChangeServer: () -> Unit,
) {
    state.notice?.let { NoticeRow(it) }
    EmptyMessage(
        title =
            stringResource(
                if (state.hasSignedIn) Res.string.mobile_sign_in_start_welcome_back else Res.string.mobile_sign_in_start_welcome,
            ),
        text = stringResource(Res.string.mobile_sign_in_start_intro),
        roomAbove = NhaSpacing.space10,
    ) { LogoMark() }
    SettingRow(
        text = state.server.host,
        icon = Res.drawable.ic_server,
        supporting = stringResource(Res.string.mobile_sign_in_start_tap_to_change),
        value = state.release,
        onClick = onChangeServer,
    )
}

@Composable
private fun NoticeRow(notice: SignInNotice) {
    val (title, text) = noticeWords(notice)
    CalloutRow(title = stringResource(title), text = stringResource(text)) {
        Icon(
            icon = if (notice == SignInNotice.NoGoogleAccount) Res.drawable.ic_circle_alert else Res.drawable.ic_external_link,
            contentDescription = null,
        )
    }
}

private fun noticeWords(notice: SignInNotice): Pair<StringResource, StringResource> =
    when (notice) {
        SignInNotice.PasskeyInBrowser -> {
            Res.string.mobile_sign_in_start_finish_in_browser to Res.string.mobile_sign_in_start_passkey_in_browser
        }

        SignInNotice.SecondFactorRequired -> {
            Res.string.mobile_sign_in_start_finish_in_browser to Res.string.mobile_sign_in_start_second_factor
        }

        SignInNotice.NoGoogleAccount -> {
            Res.string.mobile_sign_in_start_no_google_account_title to Res.string.mobile_sign_in_start_no_google_account_text
        }
    }

/** The app's logo on its own tile, in the theme's colours; the words beside it name the app's screen, so it isn't read. */
@Composable
private fun LogoMark() {
    val dark = NhaTheme.colors.background.luminance() < HALF
    Image(
        painter = painterResource(if (dark) Res.drawable.logo_mark_dark else Res.drawable.logo_mark_light),
        contentDescription = null,
        modifier = Modifier.size(NhaSpacing.space18),
    )
}

/** Each of [SignInWork], done, running or still to come. */
@Composable
private fun FinishingSteps(state: SignInUiState) {
    SignInWork.entries.forEach { work ->
        WorkStepRow(
            title = stringResource(work.step),
            state =
                when {
                    work < state.work -> WorkStepState.Done
                    work == state.work -> WorkStepState.Now
                    else -> WorkStepState.Next
                },
            supporting = state.server.host.takeIf { work == SignInWork.LinkingPhone },
        )
    }
}

private val SignInWork.step: StringResource
    get() =
        when (this) {
            SignInWork.SigningIn -> Res.string.mobile_sign_in_finishing_sign_in_step
            SignInWork.LinkingPhone -> Res.string.mobile_sign_in_finishing_link_step
            SignInWork.GettingSession -> Res.string.mobile_sign_in_finishing_get_step
        }

private val SignInWork.status: StringResource
    get() =
        when (this) {
            SignInWork.SigningIn -> Res.string.mobile_sign_in_finishing_signing_in
            SignInWork.LinkingPhone -> Res.string.mobile_sign_in_finishing_linking
            SignInWork.GettingSession -> Res.string.mobile_sign_in_finishing_getting
        }

private const val HALF = 0.5f
