package com.nothomealone.settings

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.text.intl.Locale
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.admin.UpdatesRoute
import com.nothomealone.appupdate.AppUpdatesRoute
import com.nothomealone.language.LocalAppLanguage
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.plainTextClipEntry
import com.nothomealone.platform.systemConfirmsCopy
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_members_link_copied
import com.nothomealone.resources.accounts_settings_mobile_about
import com.nothomealone.resources.accounts_settings_mobile_api_version
import com.nothomealone.resources.accounts_settings_mobile_app_and_server_status
import com.nothomealone.resources.accounts_settings_mobile_app_status
import com.nothomealone.resources.accounts_settings_mobile_app_version
import com.nothomealone.resources.accounts_settings_mobile_build
import com.nothomealone.resources.accounts_settings_mobile_builds_apk
import com.nothomealone.resources.accounts_settings_mobile_builds_fdroid
import com.nothomealone.resources.accounts_settings_mobile_builds_play
import com.nothomealone.resources.accounts_settings_mobile_builds_xcode
import com.nothomealone.resources.accounts_settings_mobile_check_for_updates
import com.nothomealone.resources.accounts_settings_mobile_checking_for_updates
import com.nothomealone.resources.accounts_settings_mobile_copy_versions
import com.nothomealone.resources.accounts_settings_mobile_data_licences
import com.nothomealone.resources.accounts_settings_mobile_data_licences_osm
import com.nothomealone.resources.accounts_settings_mobile_licences
import com.nothomealone.resources.accounts_settings_mobile_open_source
import com.nothomealone.resources.accounts_settings_mobile_privacy
import com.nothomealone.resources.accounts_settings_mobile_privacy_policy
import com.nothomealone.resources.accounts_settings_mobile_server_release
import com.nothomealone.resources.accounts_settings_mobile_share_app
import com.nothomealone.resources.accounts_settings_mobile_share_app_apk
import com.nothomealone.resources.accounts_settings_mobile_share_app_code
import com.nothomealone.resources.accounts_settings_mobile_share_app_fdroid
import com.nothomealone.resources.accounts_settings_mobile_share_app_latest_release
import com.nothomealone.resources.accounts_settings_mobile_share_app_play
import com.nothomealone.resources.accounts_settings_mobile_up_to_date
import com.nothomealone.resources.accounts_settings_mobile_updates_through_fdroid
import com.nothomealone.resources.accounts_settings_mobile_updates_through_play
import com.nothomealone.resources.accounts_settings_mobile_updates_through_xcode
import com.nothomealone.resources.accounts_settings_mobile_versions
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.ic_copy
import com.nothomealone.resources.ic_map
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_scale
import com.nothomealone.resources.ic_server
import com.nothomealone.resources.ic_share_2
import com.nothomealone.resources.ic_shield
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.resources.mobile_app_updates_title
import com.nothomealone.resources.mobile_newer_app_text
import com.nothomealone.resources.mobile_newer_app_update
import com.nothomealone.resources.mobile_version_server
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DrawnQrCode
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SettingsDock
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.version.AppSharePage
import com.nothomealone.version.AppUpdateSource
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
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
 * About, pushed from Settings: [AboutContent] wired to [viewModel]. Android 13 and later say themselves that
 * a value was copied, older ones get a snackbar.
 */
@Composable
internal fun AboutScreen(
    navigator: ShellNavigator,
    viewModel: AboutViewModel = koinViewModel(),
    browserLauncher: BrowserLauncher = koinInject(),
    openSourceLibraries: OpenSourceLibraries = koinInject(),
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
        libraryCount = rememberLibraries(openSourceLibraries)?.getOrNull()?.size,
        snackbar = snackbar,
        actions =
            AboutActions(
                onBack = navigator::back,
                onCheckForUpdates = viewModel::onCheckForUpdates,
                onShareApp = viewModel::onShareApp,
                onShareAppClosed = viewModel::onShareAppClosed,
                onOpenAppUpdates = { navigator.push(AppUpdatesRoute) },
                onOpenServerUpdates = { navigator.push(UpdatesRoute) },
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
    val onShareApp: () -> Unit = {},
    val onShareAppClosed: () -> Unit = {},
    val onOpenAppUpdates: () -> Unit = {},
    val onOpenServerUpdates: () -> Unit = {},
    val onOpenLicences: () -> Unit = {},
    val onOpenDataLicences: () -> Unit = {},
    val onOpenPrivacyPolicy: () -> Unit = {},
    val onCopy: (String) -> Unit = {},
)

/**
 * About as drawn from [uiState]: what runs where, the app's updates (or where it updates from), sharing the app,
 * the licences, of [libraryCount] libraries, and the privacy policy. Its options copy each version, for a report of a problem.
 */
@Composable
internal fun AboutContent(
    uiState: AboutUiState,
    actions: AboutActions,
    snackbar: SnackbarHostState,
    libraryCount: Int? = null,
) {
    var copying by remember { mutableStateOf(false) }
    val sections = aboutSections(uiState, libraryCount, actions)
    ScreenLayout(
        title = stringResource(Res.string.accounts_settings_mobile_about),
        status = ScreenStatus(aboutStatus(uiState)),
        onBack = actions.onBack,
        dock = { dock ->
            SettingsDock(
                state = dock,
                snackbar = snackbar,
                settings = sections.flatMap { it.found() },
                panel =
                    if (copying) {
                        copyPanel(uiState, actions.onCopy, onClose = { copying = false })
                    } else {
                        shareAppPanel(uiState.sharing, onClose = actions.onShareAppClosed)
                    },
                onOptions = { copying = true },
            )
        },
    ) { padding ->
        Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
            sections.forEach { SettingsSectionRows(it) }
        }
    }
}

@Composable
private fun aboutStatus(uiState: AboutUiState): String =
    when {
        uiState.checking -> {
            stringResource(Res.string.accounts_settings_mobile_checking_for_updates)
        }

        uiState.serverRelease != null -> {
            stringResource(Res.string.accounts_settings_mobile_app_and_server_status, uiState.appVersion, uiState.serverRelease)
        }

        else -> {
            stringResource(Res.string.accounts_settings_mobile_app_status, uiState.appVersion)
        }
    }

@Composable
private fun aboutSections(
    uiState: AboutUiState,
    libraryCount: Int?,
    actions: AboutActions,
): List<SettingsSection> =
    listOf(
        SettingsSection(
            stringResource(Res.string.accounts_settings_mobile_versions),
            appUpdateSettings(uiState, actions) + listOfNotNull(shareAppSetting(actions), serverSetting(uiState, actions)),
        ),
        SettingsSection(
            stringResource(Res.string.accounts_settings_mobile_open_source),
            listOf(
                Setting(
                    text = stringResource(Res.string.accounts_settings_mobile_licences),
                    icon = Res.drawable.ic_scale,
                    value = libraryCount?.toString(),
                    onOpen = actions.onOpenLicences,
                ),
                Setting(
                    text = stringResource(Res.string.accounts_settings_mobile_data_licences),
                    icon = Res.drawable.ic_map,
                    supporting = stringResource(Res.string.accounts_settings_mobile_data_licences_osm),
                    onOpen = actions.onOpenDataLicences,
                ),
            ),
        ),
        SettingsSection(
            stringResource(Res.string.accounts_settings_mobile_privacy),
            listOf(
                Setting(
                    text = stringResource(Res.string.accounts_settings_mobile_privacy_policy),
                    icon = Res.drawable.ic_shield,
                    opensWeb = true,
                    onOpen = actions.onOpenPrivacyPolicy,
                ),
            ),
        ),
    )

/** The direct APK updates from within the app; the other builds only say what updates them. */
@Composable
private fun appUpdateSettings(
    uiState: AboutUiState,
    actions: AboutActions,
): List<Setting> {
    val updates = stringResource(Res.string.mobile_app_updates_title)
    return when (uiState.updateSource) {
        AppUpdateSource.PlayStore -> {
            listOf(
                Setting(
                    text = updates,
                    icon = Res.drawable.ic_smartphone,
                    supporting = stringResource(Res.string.accounts_settings_mobile_updates_through_play),
                ),
            )
        }

        AppUpdateSource.FDroid -> {
            listOf(
                Setting(
                    text = updates,
                    icon = Res.drawable.ic_smartphone,
                    supporting = stringResource(Res.string.accounts_settings_mobile_updates_through_fdroid),
                ),
            )
        }

        AppUpdateSource.Xcode -> {
            listOf(
                Setting(
                    text = updates,
                    icon = Res.drawable.ic_smartphone,
                    supporting = stringResource(Res.string.accounts_settings_mobile_updates_through_xcode),
                ),
            )
        }

        AppUpdateSource.Download -> {
            listOf(
                Setting(
                    text = updates,
                    icon = Res.drawable.ic_smartphone,
                    supporting = stringResource(Res.string.accounts_settings_mobile_builds_apk),
                    onOpen = actions.onOpenAppUpdates,
                ),
                Setting(
                    text = stringResource(Res.string.accounts_settings_mobile_check_for_updates),
                    icon = Res.drawable.ic_refresh_cw,
                    pushes = false,
                    onOpen = actions.onCheckForUpdates,
                ),
            )
        }
    }
}

@Composable
private fun shareAppSetting(actions: AboutActions): Setting =
    Setting(
        text = stringResource(Res.string.accounts_settings_mobile_share_app),
        icon = Res.drawable.ic_share_2,
        pushes = false,
        onOpen = actions.onShareApp,
    )

/** The server the app talks to, which opens its updates for an admin; null while signed out. */
@Composable
private fun serverSetting(
    uiState: AboutUiState,
    actions: AboutActions,
): Setting? {
    val server = uiState.server ?: return null
    return Setting(
        text = stringResource(Res.string.mobile_version_server),
        icon = Res.drawable.ic_server,
        supporting = listOfNotNull(uiState.serverRelease, server).joinToString(" · "),
        onOpen = actions.onOpenServerUpdates.takeIf { uiState.maySeeServerUpdates },
    )
}

/** A QR code another phone scans to install the app, and what it opens there; null while [sharing] is closed. */
@Composable
private fun shareAppPanel(
    sharing: AppSharing,
    onClose: () -> Unit,
): DockPanel? {
    if (sharing == AppSharing.Closed) return null
    val title = stringResource(Res.string.accounts_settings_mobile_share_app)
    return DockPanel(key = "share-app", title = title, onClose = onClose) {
        PanelTitle(title)
        if (sharing is AppSharing.Ready) {
            PanelHint(stringResource(shareHint(sharing.address.opens)))
            DrawnQrCode(
                text = sharing.address.url,
                contentDescription = stringResource(Res.string.accounts_settings_mobile_share_app_code),
            )
        } else {
            PartLoading()
        }
    }
}

/** What scanning the code opens, and what to do there. */
private fun shareHint(page: AppSharePage): StringResource =
    when (page) {
        AppSharePage.PlayStore -> Res.string.accounts_settings_mobile_share_app_play
        AppSharePage.FDroid -> Res.string.accounts_settings_mobile_share_app_fdroid
        AppSharePage.NewestApk -> Res.string.accounts_settings_mobile_share_app_apk
        AppSharePage.LatestRelease -> Res.string.accounts_settings_mobile_share_app_latest_release
    }

/** Every version and address in full, each copied with a tap. */
@Composable
private fun copyPanel(
    uiState: AboutUiState,
    onCopy: (String) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.accounts_settings_mobile_copy_versions)
    val details =
        listOfNotNull(
            stringResource(Res.string.accounts_settings_mobile_app_version) to uiState.appVersion,
            stringResource(Res.string.accounts_settings_mobile_build) to stringResource(buildName(uiState.updateSource)),
            uiState.server?.let { stringResource(Res.string.mobile_version_server) to it },
            uiState.serverRelease?.let { stringResource(Res.string.accounts_settings_mobile_server_release) to it },
            uiState.apiVersion?.let { stringResource(Res.string.accounts_settings_mobile_api_version) to it },
        )
    return DockPanel(key = "copy-versions", title = title, onClose = onClose) {
        PanelTitle(title)
        details.forEach { (name, value) ->
            OptionRow(
                text = value,
                icon = Res.drawable.ic_copy,
                supporting = name,
                onClick = {
                    onCopy(value)
                    onClose()
                },
            )
        }
    }
}

/** The build's store, as the version details name it. */
private fun buildName(source: AppUpdateSource): StringResource =
    when (source) {
        AppUpdateSource.PlayStore -> Res.string.accounts_settings_mobile_builds_play
        AppUpdateSource.FDroid -> Res.string.accounts_settings_mobile_builds_fdroid
        AppUpdateSource.Download -> Res.string.accounts_settings_mobile_builds_apk
        AppUpdateSource.Xcode -> Res.string.accounts_settings_mobile_builds_xcode
    }
