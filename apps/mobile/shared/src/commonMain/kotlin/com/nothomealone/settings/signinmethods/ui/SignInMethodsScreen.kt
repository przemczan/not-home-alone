package com.nothomealone.settings.signinmethods.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.TextSharer
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_added
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_removed
import com.nothomealone.resources.accounts_sign_in_methods_last_for_admin
import com.nothomealone.resources.accounts_sign_in_methods_linked_unlinked
import com.nothomealone.resources.accounts_sign_in_methods_mobile_add_another_way
import com.nothomealone.resources.accounts_sign_in_methods_mobile_add_way
import com.nothomealone.resources.accounts_sign_in_methods_mobile_could_not_load
import com.nothomealone.resources.accounts_sign_in_methods_mobile_getting
import com.nothomealone.resources.accounts_sign_in_methods_mobile_making_codes
import com.nothomealone.resources.accounts_sign_in_methods_mobile_no_authenticator_app
import com.nothomealone.resources.accounts_sign_in_methods_mobile_only_password
import com.nothomealone.resources.accounts_sign_in_methods_mobile_starting_setup
import com.nothomealone.resources.accounts_sign_in_methods_mobile_ways
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_add_title
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_added
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_default_name
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_removed
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_renamed
import com.nothomealone.resources.accounts_sign_in_methods_password_changed
import com.nothomealone.resources.accounts_sign_in_methods_password_removed
import com.nothomealone.resources.common_account_menu_sign_in_methods
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_fingerprint_pattern
import com.nothomealone.resources.ic_key_round
import com.nothomealone.resources.ic_plus
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.signinmethods.data.PasskeyItem
import com.nothomealone.settings.signinmethods.data.SignInMethods
import com.nothomealone.settings.signinmethods.data.SignInMethodsRefusal
import com.nothomealone.settings.signinmethods.data.SsoProvider
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.loadErrorReason
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.components.screenPanel
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel

/**
 * Sign-in methods, pushed from Settings: [SignInMethodsContent] wired to [viewModel], its notices as snackbars. Back from
 * a Custom Tab, it reloads.
 */
@Composable
fun SignInMethodsScreen(
    navigator: ShellNavigator,
    viewModel: SignInMethodsViewModel = koinViewModel(),
    textSharer: TextSharer = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()

    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            launch { snackbar.show(getString(noticeText(notice))) }
        }
    }
    LifecycleResumeEffect(viewModel) {
        viewModel.onResumed()
        onPauseOrDispose {}
    }

    SignInMethodsContent(
        uiState = uiState,
        actions =
            remember(viewModel, navigator, textSharer) {
                viewModel.screenActions(onBack = navigator::back, onShareCodes = { textSharer.share(it) })
            },
        snackbar = snackbar,
    )
}

/** The screen's controls on [this] ViewModel. */
internal fun SignInMethodsViewModel.screenActions(
    onBack: () -> Unit = {},
    onShareCodes: (String) -> Unit = {},
) = SignInMethodsActions(
    onBack = onBack,
    onRefresh = ::refresh,
    onAddMethod = ::onAddMethod,
    onOpen = ::onOpen,
    onRemove = ::onRemove,
    onConfirmed = ::onConfirmed,
    onDismiss = ::onDismiss,
    onAddPasskey = ::onAddPasskey,
    onAddPasskeyNameChanged = ::onAddPasskeyNameChanged,
    onCreatePasskey = ::onCreatePasskey,
    onRenamePasskey = ::onRenamePasskey,
    onPasskeyNameChanged = ::onPasskeyNameChanged,
    onSavePasskeyName = ::onSavePasskeyName,
    onChangePassword = ::onChangePassword,
    onPasswordEdited = ::onPasswordEdited,
    onSavePassword = ::onSavePassword,
    // Whichever the provider, the link is made on the web's Sign-in methods.
    onLinkProvider = { onLinkProvider() },
    onSetUpProvider = ::onSetUpProvider,
    onAddAuthenticatorApp = ::onAddAuthenticatorApp,
    onOpenInAuthenticatorApp = ::onOpenInAuthenticatorApp,
    onEnterAuthenticatorAppCode = ::onEnterAuthenticatorAppCode,
    onAuthenticatorAppNameChanged = ::onAuthenticatorAppNameChanged,
    onAuthenticatorAppCodeChanged = ::onAuthenticatorAppCodeChanged,
    onAddAuthenticatorAppConfirmed = ::onAddAuthenticatorAppConfirmed,
    onRestartAuthenticatorApp = ::onRestartAuthenticatorApp,
    onOpenRecoveryCodes = ::onOpenRecoveryCodes,
    onMakeNewRecoveryCodes = ::onMakeNewRecoveryCodes,
    onSaveRecoveryCodes = ::onSaveRecoveryCodes,
    onShareCodes = onShareCodes,
    onRecoveryCodesSaved = ::onRecoveryCodesSaved,
)

/** The web's words for each notice; a failure says something went wrong, or that the server is out of reach. */
private fun noticeText(notice: SignInMethodsNotice): StringResource =
    when (notice) {
        SignInMethodsNotice.AuthenticatorAppAdded -> {
            Res.string.accounts_sign_in_methods_authenticator_apps_added
        }

        SignInMethodsNotice.AuthenticatorAppRemoved -> {
            Res.string.accounts_sign_in_methods_authenticator_apps_removed
        }

        SignInMethodsNotice.PasswordChanged -> {
            Res.string.accounts_sign_in_methods_password_changed
        }

        SignInMethodsNotice.PasswordRemoved -> {
            Res.string.accounts_sign_in_methods_password_removed
        }

        SignInMethodsNotice.PasskeyAdded -> {
            Res.string.accounts_sign_in_methods_passkeys_added
        }

        SignInMethodsNotice.PasskeyRenamed -> {
            Res.string.accounts_sign_in_methods_passkeys_renamed
        }

        SignInMethodsNotice.PasskeyRemoved -> {
            Res.string.accounts_sign_in_methods_passkeys_removed
        }

        SignInMethodsNotice.Unlinked -> {
            Res.string.accounts_sign_in_methods_linked_unlinked
        }

        SignInMethodsNotice.NoAuthenticatorApp -> {
            Res.string.accounts_sign_in_methods_mobile_no_authenticator_app
        }

        is SignInMethodsNotice.NotRemoved -> {
            when (notice.refusal) {
                SignInMethodsRefusal.LastSecondFactor -> Res.string.accounts_sign_in_methods_last_for_admin
                else -> onlyMethodText(notice.method)
            }
        }

        is SignInMethodsNotice.Failed -> {
            if (notice.cause is ApiProblemException) Res.string.common_errors_generic else Res.string.common_server_unreachable
        }
    }

/** What the screen's controls do: [SignInMethodsScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class SignInMethodsActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onAddMethod: () -> Unit = {},
    val onOpen: (SignInMethod) -> Unit = {},
    /** Asks first. */
    val onRemove: (SignInMethod) -> Unit = {},
    val onConfirmed: () -> Unit = {},
    /** Closes one layer of what is open. */
    val onDismiss: () -> Unit = {},
    /** With the new passkey's name; hands off to the web when the app can't make it. */
    val onAddPasskey: (String) -> Unit = {},
    val onAddPasskeyNameChanged: (String) -> Unit = {},
    val onCreatePasskey: () -> Unit = {},
    val onRenamePasskey: (PasskeyItem) -> Unit = {},
    val onPasskeyNameChanged: (String) -> Unit = {},
    val onSavePasskeyName: () -> Unit = {},
    val onChangePassword: () -> Unit = {},
    val onPasswordEdited: () -> Unit = {},
    val onSavePassword: (String) -> Unit = {},
    /** Hands off to the web. */
    val onLinkProvider: (SsoProvider) -> Unit = {},
    /** Hands off to the web. */
    val onSetUpProvider: () -> Unit = {},
    /** With the new app's name. */
    val onAddAuthenticatorApp: (String) -> Unit = {},
    val onOpenInAuthenticatorApp: () -> Unit = {},
    val onEnterAuthenticatorAppCode: () -> Unit = {},
    val onAuthenticatorAppNameChanged: (String) -> Unit = {},
    val onAuthenticatorAppCodeChanged: (String) -> Unit = {},
    val onAddAuthenticatorAppConfirmed: () -> Unit = {},
    val onRestartAuthenticatorApp: () -> Unit = {},
    val onOpenRecoveryCodes: () -> Unit = {},
    val onMakeNewRecoveryCodes: () -> Unit = {},
    /** The banner's "Finish your second step". */
    val onSaveRecoveryCodes: () -> Unit = {},
    val onShareCodes: (String) -> Unit = {},
    val onRecoveryCodesSaved: () -> Unit = {},
)

/**
 * The screen as drawn from [uiState]: what needs doing first, then the ways to sign in and the second step by section,
 * each opening from the dock, whose wide button adds one. [clock] says when each was last used.
 */
@Composable
internal fun SignInMethodsContent(
    uiState: SignInMethodsUiState,
    actions: SignInMethodsActions,
    snackbar: SnackbarHostState,
    clock: PhoneClock = PhoneClock(),
) {
    val methods = (uiState.methods as? LoadState.Content)?.data
    ScreenLayout(
        title = stringResource(Res.string.common_account_menu_sign_in_methods),
        status = signInMethodsStatus(uiState, clock),
        onBack = actions.onBack,
        dock = { dock ->
            Dock(state = dock, snackbar = snackbar, panel = screenPanel { signInMethodsPanel(uiState, methods, actions, clock) }) {
                if (uiState.methods is LoadState.Error) {
                    TryAgainRow(actions.onRefresh)
                } else {
                    AddRow(methods, uiState.passkeysInApp, actions)
                }
            }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            when (val state = uiState.methods) {
                LoadState.Loading -> {
                    ScreenLoading(padding)
                }

                is LoadState.Error -> {
                    ScreenMessage(
                        icon = Res.drawable.ic_key_round,
                        title = stringResource(Res.string.accounts_sign_in_methods_mobile_could_not_load),
                        text = stringResource(loadErrorReason(state.cause)),
                        padding = padding,
                    )
                }

                is LoadState.Content -> {
                    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
                        SignInMethodsList(uiState, state.data, actions, clock)
                    }
                }
            }
        }
    }
}

@Composable
private fun signInMethodsStatus(
    uiState: SignInMethodsUiState,
    clock: PhoneClock,
): ScreenStatus =
    when {
        uiState.makingRecoveryCodes -> {
            ScreenStatus(stringResource(Res.string.accounts_sign_in_methods_mobile_making_codes))
        }

        uiState.startingAuthenticatorApp -> {
            ScreenStatus(stringResource(Res.string.accounts_sign_in_methods_mobile_starting_setup))
        }

        else -> {
            loadedStatus(uiState.methods, uiState.offline, clock.zone, Res.string.accounts_sign_in_methods_mobile_getting) { methods ->
                val ways = methods.signInMethodCount
                ScreenStatus(
                    if (methods.onlyPassword) {
                        stringResource(Res.string.accounts_sign_in_methods_mobile_only_password)
                    } else {
                        pluralStringResource(Res.plurals.accounts_sign_in_methods_mobile_ways, ways, ways)
                    },
                )
            }
        }
    }

/** One with only a password is offered a passkey at once, and the other ways beside it. */
@Composable
private fun AddRow(
    methods: SignInMethods?,
    passkeysInApp: Boolean,
    actions: SignInMethodsActions,
) {
    if (methods?.onlyPassword == true) {
        val name = stringResource(Res.string.accounts_sign_in_methods_passkeys_default_name)
        DockButtonRow(
            text = stringResource(Res.string.accounts_sign_in_methods_passkeys_add_title),
            onClick = { actions.onAddPasskey(name) },
            icon = passkeyIcon(passkeysInApp),
            secondary =
                DockAction(
                    label = stringResource(Res.string.accounts_sign_in_methods_mobile_add_another_way),
                    onClick = actions.onAddMethod,
                ),
        )
    } else {
        DockButtonRow(
            text = stringResource(Res.string.accounts_sign_in_methods_mobile_add_way),
            onClick = actions.onAddMethod,
            icon = Res.drawable.ic_plus,
            enabled = methods != null,
        )
    }
}

/** The arrow out when the passkey is made on the web. */
internal fun passkeyIcon(inApp: Boolean): DrawableResource =
    if (inApp) Res.drawable.ic_fingerprint_pattern else Res.drawable.ic_external_link
