package com.nothomealone.appupdate

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_offline
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_download
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_shield
import com.nothomealone.resources.mobile_app_updates_cancelled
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
import com.nothomealone.resources.mobile_app_updates_github_refused
import com.nothomealone.resources.mobile_app_updates_github_unreachable
import com.nothomealone.resources.mobile_app_updates_github_versions
import com.nothomealone.resources.mobile_app_updates_install
import com.nothomealone.resources.mobile_app_updates_installed
import com.nothomealone.resources.mobile_app_updates_installed_version
import com.nothomealone.resources.mobile_app_updates_installing
import com.nothomealone.resources.mobile_app_updates_load_failed
import com.nothomealone.resources.mobile_app_updates_offline
import com.nothomealone.resources.mobile_app_updates_older_versions
import com.nothomealone.resources.mobile_app_updates_permission_not_now
import com.nothomealone.resources.mobile_app_updates_permission_open_settings
import com.nothomealone.resources.mobile_app_updates_permission_text
import com.nothomealone.resources.mobile_app_updates_permission_title
import com.nothomealone.resources.mobile_app_updates_release_notes
import com.nothomealone.resources.mobile_app_updates_released
import com.nothomealone.resources.mobile_app_updates_title
import com.nothomealone.resources.mobile_app_updates_up_to_date
import com.nothomealone.resources.mobile_dates_date
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.settings.RadioMark
import com.nothomealone.settings.RowDivider
import com.nothomealone.settings.SettingsCard
import com.nothomealone.settings.SettingsSectionHeader
import com.nothomealone.states.ScreenState
import com.nothomealone.states.offlineDisabled
import com.nothomealone.states.rememberOfflineGuard
import com.nothomealone.today.monthName
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.OfflineBanner
import com.nothomealone.ui.components.ProgressBar
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonCircle
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Instant

/** App updates, pushed from About, the newer-app banner and its snackbar (docs/mobile-app/decisions/0026). */
@Serializable
data object AppUpdatesRoute

/**
 * App updates: [AppUpdatesContent] wired to [viewModel]. Install waits while offline, saying why; back on
 * the screen, as from Android's setting, the install goes on once the member allowed it.
 */
@Composable
fun AppUpdatesScreen(
    onBack: () -> Unit,
    viewModel: AppUpdatesViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val offlineGuard = rememberOfflineGuard(snackbar, stringResource(Res.string.mobile_app_updates_offline))
    val offline by offlineGuard.isOffline.collectAsStateWithLifecycle()

    LifecycleResumeEffect(viewModel) {
        viewModel.onResume()
        onPauseOrDispose {}
    }

    AppUpdatesContent(
        uiState = uiState,
        offline = offline,
        snackbar = snackbar,
        actions =
            AppUpdatesActions(
                onBack = onBack,
                onRefresh = viewModel::refresh,
                onChoose = viewModel::onChoose,
                onOpenReleaseNotes = viewModel::onOpenReleaseNotes,
                onInstall = { offlineGuard.guard(viewModel::onInstall) },
                onOpenInstallSetting = viewModel::onOpenInstallSetting,
                onDismissPermission = viewModel::onDismissPermission,
            ),
    )
}

/** What the screen's controls do: [AppUpdatesScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class AppUpdatesActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onChoose: (AppVersion) -> Unit = {},
    val onOpenReleaseNotes: (UpdateVersion) -> Unit = {},
    val onInstall: () -> Unit = {},
    val onOpenInstallSetting: () -> Unit = {},
    val onDismissPermission: () -> Unit = {},
)

/**
 * App updates as drawn from [uiState]: the installed version, the versions on GitHub newest first with
 * their release notes, the line on going back when older ones are listed, where Install is, and Install.
 */
@Composable
internal fun AppUpdatesContent(
    uiState: AppUpdatesUiState,
    actions: AppUpdatesActions,
    snackbar: SnackbarHostState,
    modifier: Modifier = Modifier,
    offline: Boolean = false,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = stringResource(Res.string.mobile_app_updates_title),
            navigation = { TopBarBackButton(onClick = actions.onBack) },
            modifier = Modifier.fillMaxWidth(),
        )
        if (offline) OfflineBanner(text = stringResource(Res.string.common_offline), modifier = Modifier.fillMaxWidth())
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            ScreenState(
                state = uiState.versions,
                errorTitle = stringResource(Res.string.mobile_app_updates_load_failed),
                onRetry = actions.onRefresh,
                skeleton = { VersionsSkeleton(uiState.installedVersion) },
                isEmpty = { it.isEmpty() },
                empty = { NoVersions(actions.onRefresh) },
                errorReason = ::loadFailureReason,
                timeZone = timeZone,
                modifier = Modifier.fillMaxSize(),
            ) { versions ->
                VersionsList(uiState = uiState, versions = versions, actions = actions, offline = offline, timeZone = timeZone)
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
}

@Composable
private fun VersionsList(
    uiState: AppUpdatesUiState,
    versions: List<UpdateVersion>,
    actions: AppUpdatesActions,
    offline: Boolean,
    timeZone: TimeZone,
) {
    val busy = uiState.step is InstallStep.Downloading || uiState.step == InstallStep.Installing
    Column(modifier = Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.navigationBars)) {
        Column(
            modifier =
                Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        ) {
            InstalledVersionCard(uiState.installedVersion)
            SettingsSectionHeader(title = stringResource(Res.string.mobile_app_updates_github_versions), top = NhaSpacing.space3)
            SettingsCard(modifier = Modifier.selectableGroup()) {
                versions.forEachIndexed { index, version ->
                    if (index > 0) RowDivider()
                    VersionRow(
                        version = version,
                        chosen = version.version == uiState.chosen,
                        enabled = !busy,
                        timeZone = timeZone,
                        onChoose = { actions.onChoose(version.version) },
                        onOpenReleaseNotes = { actions.onOpenReleaseNotes(version) },
                    )
                }
            }
            if (versions.any { !it.choosable && !it.installed }) Hint(stringResource(Res.string.mobile_app_updates_older_versions))
        }
        InstallBar(uiState = uiState, busy = busy, offline = offline, actions = actions)
    }
}

@Composable
private fun InstalledVersionCard(version: String) {
    SettingsCard {
        Row(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = NhaSpacing.space14)
                    .semantics(mergeDescendants = true) {}
                    .padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = stringResource(Res.string.mobile_app_updates_installed_version),
                style = NhaTheme.typography.body,
                color = NhaTheme.colors.foreground,
                modifier = Modifier.weight(1f),
            )
            Text(text = version, style = NhaTheme.typography.mono, color = NhaTheme.colors.mutedForeground)
        }
    }
}

/**
 * One version: the radio, the version in mono with "Installed" on this app's, when it was released, and its
 * release notes. A version that can't be chosen shows faded, its release notes still open.
 */
@Composable
private fun VersionRow(
    version: UpdateVersion,
    chosen: Boolean,
    enabled: Boolean,
    timeZone: TimeZone,
    onChoose: () -> Unit,
    onOpenReleaseNotes: () -> Unit,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space18)
                .background(
                    when {
                        pressed -> colors.accentPressed
                        chosen -> colors.rowSelected
                        else -> Color.Transparent
                    },
                ).padding(end = NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            modifier =
                Modifier
                    .weight(1f)
                    .selectable(
                        selected = chosen,
                        enabled = version.choosable && enabled,
                        interactionSource = interactionSource,
                        indication = null,
                        role = Role.RadioButton,
                        onClick = onChoose,
                    ).alpha(if (version.choosable) 1f else DISABLED_ALPHA)
                    .padding(start = NhaSpacing.space4, top = NhaSpacing.space2, bottom = NhaSpacing.space2),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            RadioMark(selected = chosen)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
                Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
                    Text(text = version.version.toString(), style = NhaTheme.typography.mono, color = colors.foreground)
                    if (version.installed) Badge(text = stringResource(Res.string.mobile_app_updates_installed))
                }
                Text(
                    text = stringResource(Res.string.mobile_app_updates_released, releaseDate(version.release.publishedAt, timeZone)),
                    style = NhaTheme.typography.caption,
                    color = colors.mutedForeground,
                )
            }
        }
        // An icon, so the version and its date keep the row's width on a narrow phone.
        IconButton(
            icon = Res.drawable.ic_external_link,
            contentDescription = stringResource(Res.string.mobile_app_updates_release_notes),
            onClick = onOpenReleaseNotes,
        )
    }
}

/** The day [instant] was in [timeZone], as "3 March 2027". */
@Composable
private fun releaseDate(
    instant: Instant,
    timeZone: TimeZone,
): String {
    val date = instant.toLocalDateTime(timeZone).date
    return stringResource(Res.string.mobile_dates_date, date.day.toString(), stringResource(monthName(date.month)), date.year.toString())
}

/** Under the list: where Install is, then Install itself, or the line that this app is the newest. */
@Composable
private fun InstallBar(
    uiState: AppUpdatesUiState,
    busy: Boolean,
    offline: Boolean,
    actions: AppUpdatesActions,
) {
    val chosen = uiState.chosen
    Column(
        modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
    ) {
        StepNotice(step = uiState.step, chosen = chosen, actions = actions)
        if (chosen == null) {
            Hint(stringResource(Res.string.mobile_app_updates_up_to_date))
        } else if (uiState.step != InstallStep.AskingPermission) {
            Button(
                text = stringResource(Res.string.mobile_app_updates_install, chosen.toString()),
                onClick = actions.onInstall,
                enabled = !busy,
                loading = busy,
                leadingIcon = Res.drawable.ic_download,
                modifier = Modifier.fillMaxWidth().offlineDisabled(offline),
            )
        }
    }
}

@Composable
private fun StepNotice(
    step: InstallStep,
    chosen: AppVersion?,
    actions: AppUpdatesActions,
) {
    val version = chosen?.toString().orEmpty()
    when (step) {
        InstallStep.Idle -> {}

        InstallStep.AskingPermission -> {
            Alert(
                title = stringResource(Res.string.mobile_app_updates_permission_title),
                text = stringResource(Res.string.mobile_app_updates_permission_text),
                icon = Res.drawable.ic_shield,
                variant = AlertVariant.Warning,
                footer = {
                    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                        Button(
                            text = stringResource(Res.string.mobile_app_updates_permission_open_settings),
                            onClick = actions.onOpenInstallSetting,
                        )
                        Button(
                            text = stringResource(Res.string.mobile_app_updates_permission_not_now),
                            onClick = actions.onDismissPermission,
                            variant = ButtonVariant.Ghost,
                        )
                    }
                },
            )
        }

        is InstallStep.Downloading -> {
            Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                Hint(stringResource(Res.string.mobile_app_updates_downloading, version))
                ProgressBar(progress = step.progress, modifier = Modifier.fillMaxWidth())
            }
        }

        InstallStep.Installing -> {
            Hint(stringResource(Res.string.mobile_app_updates_installing))
        }

        InstallStep.Cancelled -> {
            Hint(stringResource(Res.string.mobile_app_updates_cancelled))
        }

        is InstallStep.Failed -> {
            Alert(
                title = stringResource(Res.string.mobile_app_updates_failed_title, version),
                text = failureText(step.failure),
                icon = Res.drawable.ic_circle_alert,
                variant = AlertVariant.Danger,
            )
        }
    }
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

@Composable
private fun Hint(text: String) {
    Text(
        text = text,
        style = NhaTheme.typography.bodySm,
        color = NhaTheme.colors.mutedForeground,
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space1),
    )
}

/** Design 11.2's empty state: GitHub lists no app version yet. */
@Composable
private fun NoVersions(onRefresh: suspend () -> Unit) {
    val scope = rememberCoroutineScope()
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()), horizontalAlignment = Alignment.CenterHorizontally) {
        EmptyState(
            icon = Res.drawable.ic_download,
            title = stringResource(Res.string.mobile_app_updates_empty_title),
            text = stringResource(Res.string.mobile_app_updates_empty_text),
            modifier = Modifier.fillMaxWidth(),
            action = {
                Button(
                    text = stringResource(Res.string.mobile_states_try_again),
                    onClick = { scope.launch { onRefresh() } },
                    variant = ButtonVariant.Secondary,
                )
            },
        )
    }
}

/** Design 11.1: the installed version is known at once; the list's rows are shaped as they will be. */
@Composable
private fun VersionsSkeleton(installedVersion: String) {
    Column(
        modifier = Modifier.fillMaxSize().padding(NhaSpacing.space4),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        InstalledVersionCard(installedVersion)
        SettingsSectionHeader(title = stringResource(Res.string.mobile_app_updates_github_versions), top = NhaSpacing.space3)
        SkeletonGroup {
            SettingsCard {
                repeat(SKELETON_ROWS) { index ->
                    if (index > 0) RowDivider()
                    Row(
                        modifier = Modifier.fillMaxWidth().heightIn(min = NhaSpacing.space18).padding(horizontal = NhaSpacing.space4),
                        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        SkeletonCircle(size = NhaSpacing.space6)
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
                            Skeleton(modifier = Modifier.width(NhaSpacing.space16).height(NhaSpacing.space4))
                            Skeleton(modifier = Modifier.width(NhaSpacing.space24).height(NhaSpacing.space3))
                        }
                    }
                }
            }
        }
    }
}

/** Why the versions couldn't load: GitHub out of reach, or GitHub refusing, as its rate limit does. */
private fun loadFailureReason(cause: Exception): StringResource =
    if (cause is GitHubRefusedException) Res.string.mobile_app_updates_github_refused else Res.string.mobile_app_updates_github_unreachable

private const val SKELETON_ROWS = 3
private const val DISABLED_ALPHA = 0.5f
