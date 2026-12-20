package com.nothomealone.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.intl.Locale
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.appupdate.AppUpdatesRoute
import com.nothomealone.auth.Logo
import com.nothomealone.language.LocalAppLanguage
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.plainTextClipEntry
import com.nothomealone.platform.systemConfirmsCopy
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_members_link_copied
import com.nothomealone.resources.accounts_settings_mobile_about
import com.nothomealone.resources.accounts_settings_mobile_android_app
import com.nothomealone.resources.accounts_settings_mobile_api_version
import com.nothomealone.resources.accounts_settings_mobile_app_version
import com.nothomealone.resources.accounts_settings_mobile_build
import com.nothomealone.resources.accounts_settings_mobile_builds_apk
import com.nothomealone.resources.accounts_settings_mobile_builds_fdroid
import com.nothomealone.resources.accounts_settings_mobile_builds_play
import com.nothomealone.resources.accounts_settings_mobile_check_for_updates
import com.nothomealone.resources.accounts_settings_mobile_data_licences
import com.nothomealone.resources.accounts_settings_mobile_licences
import com.nothomealone.resources.accounts_settings_mobile_privacy_policy
import com.nothomealone.resources.accounts_settings_mobile_server_release
import com.nothomealone.resources.accounts_settings_mobile_up_to_date
import com.nothomealone.resources.accounts_settings_mobile_updates_through_fdroid
import com.nothomealone.resources.accounts_settings_mobile_updates_through_play
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.common_settings_sections_updates
import com.nothomealone.resources.ic_globe
import com.nothomealone.resources.ic_scroll_text
import com.nothomealone.resources.ic_shield
import com.nothomealone.resources.mobile_app_updates_title
import com.nothomealone.resources.mobile_newer_app_text
import com.nothomealone.resources.mobile_newer_app_update
import com.nothomealone.resources.mobile_version_server
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.version.AppUpdateSource
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel

private const val PRIVACY_POLICY_URL = "https://notnullsoft.pl/nothomealone/privacy-policy/"
private const val PRIVACY_POLICY_URL_PL = "https://notnullsoft.pl/pl/nothomealone/privacy-policy/"

/**
 * The publisher's privacy policy for the app, in [language] where the site has it, else in English. Google
 * Play asks for it inside the app as well as on the store listing (docs/location/play-submission.md).
 */
internal fun privacyPolicyUrl(language: String): String = if (language == "pl") PRIVACY_POLICY_URL_PL else PRIVACY_POLICY_URL

/**
 * About (design 5.7), pushed from Settings: [AboutContent] wired to [viewModel]. A long-press copies a
 * value; Android 13 and later confirm it themselves, older ones get a snackbar.
 */
@Composable
internal fun AboutScreen(
    navigator: ShellNavigator,
    viewModel: AboutViewModel = koinViewModel(),
    browserLauncher: BrowserLauncher = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val language = LocalAppLanguage.current ?: Locale.current.language
    val snackbar = rememberSnackbarHostState()
    val clipboard = LocalClipboard.current
    val scope = rememberCoroutineScope()

    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            launch {
                when (notice) {
                    AboutNotice.UpToDate -> {
                        snackbar.show(getString(Res.string.accounts_settings_mobile_up_to_date))
                    }

                    AboutNotice.Unreachable -> {
                        snackbar.show(getString(Res.string.common_server_unreachable))
                    }

                    AboutNotice.NewerApp -> {
                        val result =
                            snackbar.show(getString(Res.string.mobile_newer_app_text), getString(Res.string.mobile_newer_app_update))
                        // Only the direct APK build checks, so its Update opens App updates.
                        if (result == SnackbarResult.ActionPerformed) navigator.push(AppUpdatesRoute)
                    }
                }
            }
        }
    }

    AboutContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            AboutActions(
                onBack = navigator::back,
                onCheckForUpdates = viewModel::onCheckForUpdates,
                onOpenAppUpdates = { navigator.push(AppUpdatesRoute) },
                onOpenLicences = { navigator.push(LicencesRoute) },
                onOpenDataLicences = { navigator.push(DataLicencesRoute) },
                onOpenPrivacyPolicy = { browserLauncher.openInTab(privacyPolicyUrl(language)) },
                onCopy = { text ->
                    scope.launch {
                        clipboard.setClipEntry(plainTextClipEntry(text))
                        if (!systemConfirmsCopy) snackbar.show(getString(Res.string.accounts_members_link_copied))
                    }
                },
            ),
    )
}

/** What About's rows do: [AboutScreen] wires them; tests pass only those they follow. */
internal class AboutActions(
    val onBack: () -> Unit = {},
    val onCheckForUpdates: () -> Unit = {},
    val onOpenAppUpdates: () -> Unit = {},
    val onOpenLicences: () -> Unit = {},
    val onOpenDataLicences: () -> Unit = {},
    val onOpenPrivacyPolicy: () -> Unit = {},
    /** A long-press on a value: copies it. */
    val onCopy: (String) -> Unit = {},
)

/**
 * About as drawn from [uiState] (design 5.7): the logo, then this build, where it updates from (or
 * "Check for updates" in the direct APK build), the server, the licences and the privacy policy.
 */
@Composable
internal fun AboutContent(
    uiState: AboutUiState,
    actions: AboutActions,
    snackbar: SnackbarHostState,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = stringResource(Res.string.accounts_settings_mobile_about),
            navigation = { TopBarBackButton(onClick = actions.onBack) },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            Column(
                modifier =
                    Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .windowInsetsPadding(WindowInsets.navigationBars)
                        .padding(NhaSpacing.space4),
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
            ) {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(top = NhaSpacing.space4, bottom = NhaSpacing.space1),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
                ) {
                    Logo()
                    Text(
                        text = stringResource(Res.string.accounts_settings_mobile_android_app),
                        style = NhaTheme.typography.bodySm,
                        color = NhaTheme.colors.mutedForeground,
                    )
                }
                AppCard(uiState, actions)
                ServerCard(uiState, actions.onCopy)
                SettingsCard {
                    ListRow(
                        title = stringResource(Res.string.accounts_settings_mobile_licences),
                        leading = { Icon(icon = Res.drawable.ic_scroll_text, contentDescription = null) },
                        trailing = { ListRowChevron() },
                        onClick = actions.onOpenLicences,
                    )
                    RowDivider()
                    ListRow(
                        title = stringResource(Res.string.accounts_settings_mobile_data_licences),
                        leading = { Icon(icon = Res.drawable.ic_globe, contentDescription = null) },
                        trailing = { ListRowChevron() },
                        onClick = actions.onOpenDataLicences,
                    )
                    RowDivider()
                    SettingsRow(
                        icon = Res.drawable.ic_shield,
                        title = stringResource(Res.string.accounts_settings_mobile_privacy_policy),
                        onClick = actions.onOpenPrivacyPolicy,
                        opensWeb = true,
                    )
                }
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
}

@Composable
private fun AppCard(
    uiState: AboutUiState,
    actions: AboutActions,
) {
    SettingsCard {
        ValueRow(stringResource(Res.string.accounts_settings_mobile_app_version), uiState.appVersion, mono = true, onCopy = actions.onCopy)
        RowDivider()
        ValueRow(
            stringResource(Res.string.accounts_settings_mobile_build),
            stringResource(buildName(uiState.updateSource)),
            onCopy = actions.onCopy,
        )
        RowDivider()
        when (uiState.updateSource) {
            AppUpdateSource.PlayStore -> {
                UpdatesRow(stringResource(Res.string.accounts_settings_mobile_updates_through_play), actions.onCopy)
            }

            AppUpdateSource.FDroid -> {
                UpdatesRow(stringResource(Res.string.accounts_settings_mobile_updates_through_fdroid), actions.onCopy)
            }

            AppUpdateSource.Download -> {
                ListRow(
                    title = stringResource(Res.string.mobile_app_updates_title),
                    trailing = { ListRowChevron() },
                    onClick = actions.onOpenAppUpdates,
                )
                RowDivider()
                ListRow(
                    title = stringResource(Res.string.accounts_settings_mobile_check_for_updates),
                    trailing = if (uiState.checking) ({ Spinner() }) else null,
                    onClick = actions.onCheckForUpdates,
                )
            }
        }
    }
}

@Composable
private fun UpdatesRow(
    value: String,
    onCopy: (String) -> Unit,
) {
    ValueRow(stringResource(Res.string.common_settings_sections_updates), value, onCopy = onCopy)
}

/** The server's rows, each shown once known: its address, its release and the API version both speak. */
@Composable
private fun ServerCard(
    uiState: AboutUiState,
    onCopy: (String) -> Unit,
) {
    val rows =
        listOfNotNull(
            uiState.server?.let { stringResource(Res.string.mobile_version_server) to it },
            uiState.serverRelease?.let { stringResource(Res.string.accounts_settings_mobile_server_release) to it },
            uiState.apiVersion?.let { stringResource(Res.string.accounts_settings_mobile_api_version) to it },
        )
    if (rows.isEmpty()) return
    SettingsCard {
        rows.forEachIndexed { index, (title, value) ->
            if (index > 0) RowDivider()
            ValueRow(title, value, mono = true, onCopy = onCopy)
        }
    }
}

/**
 * A row with its [value] at the end, as on the design's About card, in mono for versions and addresses.
 * A long-press copies the value; screen readers offer it as the row's long-press action.
 */
@Composable
private fun ValueRow(
    title: String,
    value: String,
    onCopy: (String) -> Unit,
    mono: Boolean = false,
) {
    val colors = NhaTheme.colors
    val haptics = LocalHapticFeedback.current
    val copy = {
        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
        onCopy(value)
    }
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space14)
                .pointerInput(value) { detectTapGestures(onLongPress = { copy() }) }
                .semantics(mergeDescendants = true) {
                    onLongClick {
                        copy()
                        true
                    }
                }.padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text = title, style = NhaTheme.typography.body, color = colors.foreground)
        Text(
            text = value,
            style = if (mono) NhaTheme.typography.mono else NhaTheme.typography.body,
            color = colors.mutedForeground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.End,
            modifier = Modifier.weight(1f),
        )
    }
}

/** The build's store, as About's Build row names it. */
private fun buildName(source: AppUpdateSource) =
    when (source) {
        AppUpdateSource.PlayStore -> Res.string.accounts_settings_mobile_builds_play
        AppUpdateSource.FDroid -> Res.string.accounts_settings_mobile_builds_fdroid
        AppUpdateSource.Download -> Res.string.accounts_settings_mobile_builds_apk
    }
