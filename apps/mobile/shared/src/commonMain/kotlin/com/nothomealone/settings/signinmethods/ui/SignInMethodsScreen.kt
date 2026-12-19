package com.nothomealone.settings.signinmethods.ui

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_added
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_default_name
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_removed
import com.nothomealone.resources.accounts_sign_in_methods_intro
import com.nothomealone.resources.accounts_sign_in_methods_last_for_admin
import com.nothomealone.resources.accounts_sign_in_methods_linked_only_method
import com.nothomealone.resources.accounts_sign_in_methods_linked_unlinked
import com.nothomealone.resources.accounts_sign_in_methods_load_failed
import com.nothomealone.resources.accounts_sign_in_methods_loading
import com.nothomealone.resources.accounts_sign_in_methods_mobile_no_authenticator_app
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_added
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_only_method
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_removed
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_renamed
import com.nothomealone.resources.accounts_sign_in_methods_password_changed
import com.nothomealone.resources.accounts_sign_in_methods_password_only_method
import com.nothomealone.resources.accounts_sign_in_methods_password_removed
import com.nothomealone.resources.common_account_menu_sign_in_methods
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_recovery_codes_prompt_action
import com.nothomealone.resources.common_recovery_codes_prompt_banner_title
import com.nothomealone.resources.common_recovery_codes_prompt_body
import com.nothomealone.resources.common_second_factor_prompt_action
import com.nothomealone.resources.common_second_factor_prompt_banner_title
import com.nothomealone.resources.common_second_factor_prompt_body
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.ic_shield_alert
import com.nothomealone.settings.signinmethods.data.PasskeyItem
import com.nothomealone.settings.signinmethods.data.SignInMethods
import com.nothomealone.settings.signinmethods.data.SignInMethodsRefusal
import com.nothomealone.settings.signinmethods.data.SsoLinkItem
import com.nothomealone.settings.signinmethods.data.SsoProvider
import com.nothomealone.settings.signinmethods.data.TotpItem
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.PullToRefresh
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * Sign-in methods (designs 13.1–13.13), pushed from Settings: [SignInMethodsContent] wired to [viewModel],
 * its notices as snackbars and its sheets and dialogs over it. Back from a Custom Tab, it reloads.
 */
@Composable
fun SignInMethodsScreen(
    navigator: ShellNavigator,
    viewModel: SignInMethodsViewModel = koinViewModel(),
    clock: Clock = koinInject(),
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
        actions = remember(viewModel, navigator) { viewModel.screenActions(onBack = navigator::back) },
        snackbar = snackbar,
        now = clock.now(),
    )
    SignInMethodsOverlayHost(overlay = uiState.overlay, viewModel = viewModel)
}

/** The screen's controls on [this] ViewModel. */
internal fun SignInMethodsViewModel.screenActions(onBack: () -> Unit) =
    SignInMethodsActions(
        onBack = onBack,
        onRefresh = ::refresh,
        onAddAuthenticatorApp = ::onAddAuthenticatorApp,
        onRemoveAuthenticatorApp = ::onRemoveAuthenticatorApp,
        onMakeNewRecoveryCodes = ::onMakeNewRecoveryCodes,
        onSaveRecoveryCodes = ::onSaveRecoveryCodes,
        onChangePassword = ::onChangePassword,
        onRemovePassword = ::onRemovePassword,
        onOpenPasskey = ::onOpenPasskey,
        onAddPasskey = ::onAddPasskey,
        // Whichever the provider, the link is made on the web's Sign-in methods.
        onLinkProvider = { onLinkProvider() },
        onSetUpProvider = ::onSetUpProvider,
        onUnlink = ::onUnlink,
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
            notRemovedText(notice)
        }

        is SignInMethodsNotice.Failed -> {
            if (notice.cause is ApiProblemException) Res.string.common_errors_generic else Res.string.common_server_unreachable
        }
    }

private fun notRemovedText(notice: SignInMethodsNotice.NotRemoved): StringResource =
    if (notice.refusal == SignInMethodsRefusal.LastSecondFactor) {
        Res.string.accounts_sign_in_methods_last_for_admin
    } else {
        when (notice.target) {
            is ConfirmTarget.Passkey -> Res.string.accounts_sign_in_methods_passkeys_only_method
            is ConfirmTarget.LinkedSignIn -> Res.string.accounts_sign_in_methods_linked_only_method
            else -> Res.string.accounts_sign_in_methods_password_only_method
        }
    }

/** What the screen's controls do: [SignInMethodsScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class SignInMethodsActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    /** "Add app", and the "Add a second step" alert's button, with the new app's name. */
    val onAddAuthenticatorApp: (String) -> Unit = {},
    val onRemoveAuthenticatorApp: (TotpItem) -> Unit = {},
    val onMakeNewRecoveryCodes: () -> Unit = {},
    /** The "Finish your second step" alert's button. */
    val onSaveRecoveryCodes: () -> Unit = {},
    val onChangePassword: () -> Unit = {},
    val onRemovePassword: () -> Unit = {},
    val onOpenPasskey: (PasskeyItem) -> Unit = {},
    /** With the new passkey's name; hands off to the web when the app can't make it. */
    val onAddPasskey: (String) -> Unit = {},
    /** Hands off to the web. */
    val onLinkProvider: (SsoProvider) -> Unit = {},
    /** Hands off to the web. */
    val onSetUpProvider: () -> Unit = {},
    val onUnlink: (SsoLinkItem) -> Unit = {},
)

/**
 * The page as drawn from [uiState]: the 13.9 alert while it's due, what the page is for, and a card each for
 * the password, passkeys, linked sign-ins, authenticator apps and recovery codes, in the web's order.
 * [now] and [timeZone] say when each was added and last used.
 */
@Composable
internal fun SignInMethodsContent(
    uiState: SignInMethodsUiState,
    actions: SignInMethodsActions,
    snackbar: SnackbarHostState,
    now: Instant,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
    scrollState: ScrollState = rememberScrollState(),
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = stringResource(Res.string.common_account_menu_sign_in_methods),
            navigation = { TopBarBackButton(onClick = actions.onBack) },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            ScreenState(
                state = uiState.methods,
                // The design's title is the web's message without its full stop.
                errorTitle = stringResource(Res.string.accounts_sign_in_methods_load_failed),
                onRetry = actions.onRefresh,
                skeleton = { SignInMethodsSkeleton() },
                timeZone = timeZone,
            ) { methods ->
                Cards(
                    uiState = uiState,
                    methods = methods,
                    actions = actions,
                    dates = MethodDates(now, timeZone),
                    scrollState = scrollState,
                )
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
}

@Composable
private fun Cards(
    uiState: SignInMethodsUiState,
    methods: SignInMethods,
    actions: SignInMethodsActions,
    dates: MethodDates,
    scrollState: ScrollState,
) {
    val scope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }
    PullToRefresh(
        refreshing = refreshing,
        onRefresh = {
            scope.launch {
                refreshing = true
                try {
                    actions.onRefresh()
                } finally {
                    refreshing = false
                }
            }
        },
        modifier = Modifier.fillMaxSize(),
    ) {
        Column(
            modifier =
                Modifier
                    .fillMaxSize()
                    .verticalScroll(scrollState)
                    .windowInsetsPadding(WindowInsets.navigationBars)
                    .padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            uiState.banner?.let { banner ->
                SecondStepAlert(
                    banner = banner,
                    working = uiState.startingAuthenticatorApp || uiState.makingRecoveryCodes,
                    actions = actions,
                )
            }
            Text(
                text = stringResource(Res.string.accounts_sign_in_methods_intro),
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.mutedForeground,
            )
            PasswordCard(methods, actions)
            PasskeysCard(methods, inApp = uiState.passkeysInApp, actions = actions, dates = dates)
            LinkedSignInsCard(
                methods = methods,
                providersToLink = uiState.providersToLink,
                noProvider = uiState.noProvider,
                isAdmin = uiState.isAdmin,
                actions = actions,
                dates = dates,
            )
            AuthenticatorAppsCard(methods, starting = uiState.startingAuthenticatorApp, actions = actions, dates = dates)
            RecoveryCodesCard(methods.recoveryCodes, actions)
        }
    }
}

/**
 * The 13.9 alert, as the web's SecondFactorBanner: "Add a second step" opens 13.2 here, and "Finish your
 * second step" makes the recovery codes and opens 13.3.
 */
@Composable
private fun SecondStepAlert(
    banner: SecondStepBanner,
    working: Boolean,
    actions: SignInMethodsActions,
) {
    val defaultName = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_default_name)
    val (title, text, action) =
        when (banner) {
            SecondStepBanner.AddSecondStep -> {
                Triple(
                    Res.string.common_second_factor_prompt_banner_title,
                    Res.string.common_second_factor_prompt_body,
                    Res.string.common_second_factor_prompt_action,
                )
            }

            SecondStepBanner.SaveRecoveryCodes -> {
                Triple(
                    Res.string.common_recovery_codes_prompt_banner_title,
                    Res.string.common_recovery_codes_prompt_body,
                    Res.string.common_recovery_codes_prompt_action,
                )
            }
        }
    Alert(
        text = stringResource(text),
        title = stringResource(title),
        variant = AlertVariant.Warning,
        icon = Res.drawable.ic_shield_alert,
        footer = {
            Button(
                text = stringResource(action),
                onClick = {
                    when (banner) {
                        SecondStepBanner.AddSecondStep -> actions.onAddAuthenticatorApp(defaultName)
                        SecondStepBanner.SaveRecoveryCodes -> actions.onSaveRecoveryCodes()
                    }
                },
                variant = ButtonVariant.Secondary,
                loading = working,
            )
        },
        modifier = Modifier.fillMaxWidth(),
    )
}

/** The intro and three cards, while the methods first load (design 11.1). */
@Composable
private fun SignInMethodsSkeleton() {
    SkeletonGroup(contentDescription = stringResource(Res.string.accounts_sign_in_methods_loading)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space4))
            Skeleton(modifier = Modifier.fillMaxWidth(INTRO_END_WIDTH).height(NhaSpacing.space4))
            repeat(SKELETON_CARDS) {
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
                        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
                    ) {
                        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5)) {
                            Skeleton(modifier = Modifier.size(NhaSpacing.space5), shape = RoundedCornerShape(NhaRadius.sm))
                            Skeleton(modifier = Modifier.fillMaxWidth(TITLE_WIDTH).height(NhaSpacing.space5))
                        }
                        Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space3))
                        Skeleton(modifier = Modifier.fillMaxWidth(DETAIL_WIDTH).height(NhaSpacing.space3))
                        Skeleton(
                            modifier = Modifier.fillMaxWidth(BUTTON_WIDTH).height(NhaSpacing.controlLg),
                            shape = RoundedCornerShape(NhaRadius.md),
                        )
                    }
                }
            }
        }
    }
}

private const val SKELETON_CARDS = 3
private const val INTRO_END_WIDTH = 0.6f
private const val TITLE_WIDTH = 0.4f
private const val DETAIL_WIDTH = 0.7f
private const val BUTTON_WIDTH = 0.45f
