package com.nothomealone.appupdate

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_versions
import com.nothomealone.resources.common_settings_updates_betas_label
import com.nothomealone.resources.common_settings_updates_mobile_updates
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_download
import com.nothomealone.resources.ic_flask_conical
import com.nothomealone.resources.ic_package
import com.nothomealone.resources.mobile_app_updates_betas_hint
import com.nothomealone.resources.mobile_app_updates_cancelled
import com.nothomealone.resources.mobile_app_updates_confirm_next
import com.nothomealone.resources.mobile_app_updates_downloading
import com.nothomealone.resources.mobile_app_updates_empty_text
import com.nothomealone.resources.mobile_app_updates_empty_title
import com.nothomealone.resources.mobile_app_updates_failed_bad_signature
import com.nothomealone.resources.mobile_app_updates_failed_hash_mismatch
import com.nothomealone.resources.mobile_app_updates_failed_missing_file
import com.nothomealone.resources.mobile_app_updates_failed_not_listed
import com.nothomealone.resources.mobile_app_updates_failed_refused
import com.nothomealone.resources.mobile_app_updates_failed_refused_no_reason
import com.nothomealone.resources.mobile_app_updates_failed_title
import com.nothomealone.resources.mobile_app_updates_failed_unreachable
import com.nothomealone.resources.mobile_app_updates_from_github
import com.nothomealone.resources.mobile_app_updates_getting
import com.nothomealone.resources.mobile_app_updates_getting_ready
import com.nothomealone.resources.mobile_app_updates_github_refused
import com.nothomealone.resources.mobile_app_updates_github_unreachable
import com.nothomealone.resources.mobile_app_updates_installed
import com.nothomealone.resources.mobile_app_updates_installing
import com.nothomealone.resources.mobile_app_updates_load_failed
import com.nothomealone.resources.mobile_app_updates_megabytes
import com.nothomealone.resources.mobile_app_updates_megabytes_done
import com.nothomealone.resources.mobile_app_updates_newest
import com.nothomealone.resources.mobile_app_updates_out
import com.nothomealone.resources.mobile_app_updates_ready
import com.nothomealone.resources.mobile_app_updates_released
import com.nothomealone.resources.mobile_app_updates_runs
import com.nothomealone.resources.mobile_app_updates_title
import com.nothomealone.resources.mobile_dates_date
import com.nothomealone.states.OfflineState
import com.nothomealone.text.shortMonthName
import com.nothomealone.ui.components.BigNumber
import com.nothomealone.ui.components.CalloutRow
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.Meter
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenHint
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SectionMoreRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SettingRow
import com.nothomealone.ui.components.SettingSwitchRow
import com.nothomealone.ui.components.StatusDot
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.sectionRows
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.flow.map
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import kotlin.math.roundToInt
import kotlin.time.Instant

/** App updates, pushed from About and from Today's word of a newer app (docs/mobile-app/decisions/0026). */
@Serializable
data object AppUpdatesRoute

/**
 * App updates: [AppUpdatesContent] wired to [viewModel]. Back on the screen, as from Android's setting, the
 * install goes on once the member allowed it.
 */
@Composable
fun AppUpdatesScreen(
    onBack: () -> Unit,
    viewModel: AppUpdatesViewModel = koinViewModel(),
    offlineState: OfflineState = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val offline by remember(offlineState) { offlineState.offline.map { it != null } }
        .collectAsStateWithLifecycle(offlineState.isOffline)

    LifecycleResumeEffect(viewModel) {
        viewModel.onResume()
        onPauseOrDispose {}
    }

    AppUpdatesContent(
        uiState = uiState,
        offline = offline,
        actions =
            AppUpdatesActions(
                onBack = onBack,
                onRefresh = viewModel::refresh,
                onOpenReleaseNotes = viewModel::onOpenReleaseNotes,
                onInstall = viewModel::onInstall,
                onInstallVersion = viewModel::onInstallVersion,
                onStopDownload = viewModel::onStopDownload,
                onOpenInstallSetting = viewModel::onOpenInstallSetting,
                onDismissPermission = viewModel::onDismissPermission,
                onIncludeBetas = viewModel::onIncludeBetas,
            ),
    )
}

/** What the screen's controls do: [AppUpdatesScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class AppUpdatesActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh, "Try again" and "Check for updates". */
    val onRefresh: suspend () -> Unit = {},
    val onOpenReleaseNotes: (UpdateVersion) -> Unit = {},
    val onInstall: () -> Unit = {},
    val onInstallVersion: (AppVersion) -> Unit = {},
    val onStopDownload: () -> Unit = {},
    val onOpenInstallSetting: () -> Unit = {},
    val onDismissPermission: () -> Unit = {},
    val onIncludeBetas: (Boolean) -> Unit = {},
)

/**
 * App updates as drawn from [uiState]: the version to install in large with where its install is, then every version on
 * GitHub, newest first, each opening from the dock with its release notes.
 */
@Composable
internal fun AppUpdatesContent(
    uiState: AppUpdatesUiState,
    actions: AppUpdatesActions,
    modifier: Modifier = Modifier,
    offline: Boolean = false,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    var opened by rememberSaveable { mutableStateOf<String?>(null) }
    val versions = (uiState.versions as? LoadState.Content)?.data.orEmpty()
    ScreenLayout(
        title = stringResource(Res.string.mobile_app_updates_title),
        status = statusOf(uiState, offline, timeZone),
        onBack = actions.onBack,
        dock = { dock ->
            AppUpdatesDock(
                state = dock,
                uiState = uiState,
                opened = versions.firstOrNull { it.version.toString() == opened },
                offline = offline,
                timeZone = timeZone,
                actions = actions,
                onClose = { opened = null },
            )
        },
        modifier = modifier,
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            when (val loaded = uiState.versions) {
                LoadState.Loading -> {
                    LoadingRows()
                }

                is LoadState.Error -> {
                    ScreenMessage(
                        icon = Res.drawable.ic_download,
                        title = stringResource(Res.string.mobile_app_updates_load_failed),
                        text = stringResource(loadFailureReason(loaded.cause)),
                        padding = padding,
                    )
                }

                is LoadState.Content -> {
                    if (versions.isEmpty()) {
                        ScreenMessage(
                            icon = Res.drawable.ic_download,
                            title = stringResource(Res.string.mobile_app_updates_empty_title),
                            text = stringResource(Res.string.mobile_app_updates_empty_text),
                            padding = padding,
                        )
                    } else {
                        Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
                            InstallState(uiState)
                            IncludeBetas(uiState, actions.onIncludeBetas)
                            Versions(versions, timeZone, onOpen = { opened = it.version.toString() })
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun statusOf(
    uiState: AppUpdatesUiState,
    offline: Boolean,
    timeZone: TimeZone,
): ScreenStatus {
    val version = uiState.chosen?.toString().orEmpty()
    return when (uiState.step) {
        is InstallStep.Downloading -> {
            ScreenStatus(stringResource(Res.string.mobile_app_updates_downloading, version), StatusDot.Live)
        }

        InstallStep.Installing -> {
            ScreenStatus(stringResource(Res.string.mobile_app_updates_installing, version), StatusDot.Live)
        }

        else -> {
            loadedStatus(uiState.versions, offline, timeZone, Res.string.mobile_app_updates_getting) {
                ScreenStatus(stringResource(Res.string.mobile_app_updates_runs, uiState.installedVersion))
            }
        }
    }
}

/** The version to install, or this app's when it is the newest, with how far the install is and what comes next. */
@Composable
private fun InstallState(uiState: AppUpdatesUiState) {
    val step = uiState.step
    val chosen = uiState.chosen?.toString()
    if (step is InstallStep.Failed) FailedRow(version = chosen.orEmpty(), failure = step.failure)
    when {
        chosen == null -> {
            BigNumber(uiState.installedVersion, stringResource(Res.string.mobile_app_updates_newest))
        }

        step is InstallStep.Downloading -> {
            BigNumber(chosen, downloadedText(step.progress))
            DownloadMeter(step.progress)
        }

        step == InstallStep.Installing -> {
            BigNumber(chosen, stringResource(Res.string.mobile_app_updates_ready))
        }

        else -> {
            BigNumber(chosen, stringResource(Res.string.mobile_app_updates_out))
        }
    }
    ScreenHint(
        stringResource(
            when (step) {
                is InstallStep.Downloading, InstallStep.Installing -> Res.string.mobile_app_updates_confirm_next
                InstallStep.Cancelled -> Res.string.mobile_app_updates_cancelled
                else -> Res.string.mobile_app_updates_from_github
            },
        ),
    )
}

@Composable
private fun downloadedText(progress: DownloadProgress?): String {
    if (progress == null) return stringResource(Res.string.mobile_app_updates_getting_ready)
    val done = progress.received.inMegabytes()
    return if (progress.total == null) {
        stringResource(Res.string.mobile_app_updates_megabytes_done, done)
    } else {
        stringResource(Res.string.mobile_app_updates_megabytes, done, progress.total.inMegabytes())
    }
}

private fun Long.inMegabytes(): String = (this / BYTES_PER_MEGABYTE).roundToInt().toString()

/** Nothing while the size isn't known. */
@Composable
private fun DownloadMeter(progress: DownloadProgress?) {
    val total = progress?.total ?: return
    Meter(part = (progress.received * METER_PARTS / total).toInt().coerceAtMost(METER_PARTS), all = METER_PARTS)
}

@Composable
private fun FailedRow(
    version: String,
    failure: InstallFailure,
) = CalloutRow(title = stringResource(Res.string.mobile_app_updates_failed_title, version), text = failureText(failure)) {
    Icon(icon = Res.drawable.ic_circle_alert, contentDescription = null, tint = NhaTheme.colors.destructiveText)
}

@Composable
private fun failureText(failure: InstallFailure): String =
    when (failure) {
        InstallFailure.Unreachable -> {
            stringResource(Res.string.mobile_app_updates_failed_unreachable)
        }

        is InstallFailure.NotVerified -> {
            stringResource(
                when (failure.reason) {
                    ReleaseVerificationFailure.MissingFile -> Res.string.mobile_app_updates_failed_missing_file
                    ReleaseVerificationFailure.BadSignature -> Res.string.mobile_app_updates_failed_bad_signature
                    ReleaseVerificationFailure.NotListed -> Res.string.mobile_app_updates_failed_not_listed
                    ReleaseVerificationFailure.HashMismatch -> Res.string.mobile_app_updates_failed_hash_mismatch
                },
            )
        }

        is InstallFailure.Refused -> {
            failure.reason?.let { stringResource(Res.string.mobile_app_updates_failed_refused, it) }
                ?: stringResource(Res.string.mobile_app_updates_failed_refused_no_reason)
        }
    }

/** Whether this phone is offered betas; it waits while a version is being installed. */
@Composable
private fun IncludeBetas(
    uiState: AppUpdatesUiState,
    onIncludeBetas: (Boolean) -> Unit,
) {
    val on = uiState.includeBetas ?: return
    SectionTitle(stringResource(Res.string.common_settings_updates_mobile_updates))
    SettingSwitchRow(
        text = stringResource(Res.string.common_settings_updates_betas_label),
        icon = Res.drawable.ic_flask_conical,
        checked = on,
        onCheckedChange = onIncludeBetas,
        supporting = stringResource(Res.string.mobile_app_updates_betas_hint),
        enabled = uiState.step !is InstallStep.Downloading && uiState.step != InstallStep.Installing,
    )
}

@Composable
private fun Versions(
    versions: List<UpdateVersion>,
    timeZone: TimeZone,
    onOpen: (UpdateVersion) -> Unit,
) {
    var expanded by rememberSaveable { mutableStateOf(false) }
    val title = stringResource(Res.string.accounts_settings_mobile_versions)
    val shown = versions.sectionRows(expanded)
    SectionTitle(title)
    shown.forEach { version ->
        SettingRow(
            text = version.version.toString(),
            icon = Res.drawable.ic_package,
            supporting = releasedText(version, timeZone),
            value = if (version.installed) stringResource(Res.string.mobile_app_updates_installed) else null,
            onClick = { onOpen(version) },
        )
    }
    if (shown.size < versions.size) SectionMoreRow(versions.size - shown.size, title, onClick = { expanded = true })
}

/** When [version] was released, as "Released 3 Mar 2027". */
@Composable
internal fun releasedText(
    version: UpdateVersion,
    timeZone: TimeZone,
): String = stringResource(Res.string.mobile_app_updates_released, releaseDate(version.release.publishedAt, timeZone))

@Composable
private fun releaseDate(
    instant: Instant,
    timeZone: TimeZone,
): String {
    val date = instant.toLocalDateTime(timeZone).date
    val month = stringResource(shortMonthName(date.month))
    return stringResource(Res.string.mobile_dates_date, date.day.toString(), month, date.year.toString())
}

/** Why the versions couldn't load: GitHub out of reach, or GitHub refusing, as its rate limit does. */
private fun loadFailureReason(cause: Exception): StringResource =
    if (cause is GitHubRefusedException) Res.string.mobile_app_updates_github_refused else Res.string.mobile_app_updates_github_unreachable

private const val BYTES_PER_MEGABYTE = 1024.0 * 1024
private const val METER_PARTS = 1000
