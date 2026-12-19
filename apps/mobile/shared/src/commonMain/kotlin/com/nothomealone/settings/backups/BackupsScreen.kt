package com.nothomealone.settings.backups

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.intl.Locale
import androidx.compose.ui.unit.Dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.chat.upload.formatBytes
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.common_settings_backups_archive_reason_not_mounted
import com.nothomealone.resources.common_settings_backups_archive_reason_not_writable
import com.nothomealone.resources.common_settings_backups_archive_reason_out_of_space
import com.nothomealone.resources.common_settings_backups_archive_reason_target_missing
import com.nothomealone.resources.common_settings_backups_back_up_now_busy
import com.nothomealone.resources.common_settings_backups_back_up_now_button
import com.nothomealone.resources.common_settings_backups_back_up_now_done
import com.nothomealone.resources.common_settings_backups_back_up_now_failed
import com.nothomealone.resources.common_settings_backups_back_up_now_running
import com.nothomealone.resources.common_settings_backups_copied
import com.nothomealone.resources.common_settings_backups_copy_command
import com.nothomealone.resources.common_settings_backups_copy_failed
import com.nothomealone.resources.common_settings_backups_data_volume_below_reserve
import com.nothomealone.resources.common_settings_backups_data_volume_free
import com.nothomealone.resources.common_settings_backups_data_volume_reserve
import com.nothomealone.resources.common_settings_backups_data_volume_title
import com.nothomealone.resources.common_settings_backups_failing_not_mounted
import com.nothomealone.resources.common_settings_backups_failing_not_writable
import com.nothomealone.resources.common_settings_backups_failing_out_of_space
import com.nothomealone.resources.common_settings_backups_failing_snapshot_failed
import com.nothomealone.resources.common_settings_backups_failing_target_missing
import com.nothomealone.resources.common_settings_backups_failing_title
import com.nothomealone.resources.common_settings_backups_intro
import com.nothomealone.resources.common_settings_backups_kind_daily
import com.nothomealone.resources.common_settings_backups_kind_manual
import com.nothomealone.resources.common_settings_backups_kind_pre_restore
import com.nothomealone.resources.common_settings_backups_kind_pre_update
import com.nothomealone.resources.common_settings_backups_load_failed
import com.nothomealone.resources.common_settings_backups_moment_and_size
import com.nothomealone.resources.common_settings_backups_none
import com.nothomealone.resources.common_settings_backups_off_server_folder
import com.nothomealone.resources.common_settings_backups_off_server_free_space
import com.nothomealone.resources.common_settings_backups_off_server_last_copy
import com.nothomealone.resources.common_settings_backups_off_server_not_set
import com.nothomealone.resources.common_settings_backups_off_server_set_in_container
import com.nothomealone.resources.common_settings_backups_off_server_set_with_script
import com.nothomealone.resources.common_settings_backups_off_server_title
import com.nothomealone.resources.common_settings_backups_on_server_kept
import com.nothomealone.resources.common_settings_backups_on_server_last_snapshot
import com.nothomealone.resources.common_settings_backups_on_server_next_run
import com.nothomealone.resources.common_settings_backups_on_server_none_kept
import com.nothomealone.resources.common_settings_backups_on_server_not_scheduled
import com.nothomealone.resources.common_settings_backups_on_server_restore_hint
import com.nothomealone.resources.common_settings_backups_on_server_title
import com.nothomealone.resources.common_settings_backups_outcome_failed
import com.nothomealone.resources.common_settings_backups_outcome_ok
import com.nothomealone.resources.common_settings_backups_outcome_skipped
import com.nothomealone.resources.common_settings_backups_unknown
import com.nothomealone.resources.common_settings_sections_backups
import com.nothomealone.resources.ic_archive
import com.nothomealone.resources.ic_folder
import com.nothomealone.resources.ic_hard_drive
import com.nothomealone.resources.ic_server
import com.nothomealone.settings.Description
import com.nothomealone.settings.DescriptionList
import com.nothomealone.settings.InstallMethod
import com.nothomealone.settings.MutedText
import com.nothomealone.settings.ServerSettingsCard
import com.nothomealone.settings.SettingsSubSection
import com.nothomealone.settings.ValueText
import com.nothomealone.settings.longDate
import com.nothomealone.settings.moment
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BadgeTone
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.CommandField
import com.nothomealone.ui.components.Skeleton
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
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * Settings › Backups (designs 15.1 and 15.5), pushed from Settings › Backups: [BackupsContent] wired to
 * [viewModel], its notices shown as snackbars. No live event says the backups changed, so coming back to the
 * screen loads them again. Whoever may not see it gets 11.14 from the screen that pushes it.
 */
@Composable
fun BackupsScreen(
    navigator: ShellNavigator,
    viewModel: BackupsViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()

    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            launch { snackbar.show(noticeText(notice)) }
        }
    }
    RefreshOnReturn(key = viewModel, refresh = viewModel::refresh)

    BackupsContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            remember(viewModel, navigator) {
                BackupsActions(
                    onBack = navigator::back,
                    onRefresh = viewModel::refresh,
                    onBackUpNow = viewModel::backUpNow,
                )
            },
    )
}

private suspend fun noticeText(notice: BackupsNotice): String =
    when (notice) {
        BackupsNotice.SnapshotTaken -> getString(Res.string.common_settings_backups_back_up_now_done)
    }

/** What the screen's controls do: [BackupsScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class BackupsActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onBackUpNow: () -> Unit = {},
)

/**
 * Settings › Backups as drawn from [uiState], card for card as the web's page: the danger alert while the daily
 * backup fails (15.5), the intro, On the server with Back up now and the kept snapshots, Off the server, and Free
 * space. Moments read in [timeZone].
 */
@Composable
internal fun BackupsContent(
    uiState: BackupsUiState,
    actions: BackupsActions,
    snackbar: SnackbarHostState,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = stringResource(Res.string.common_settings_sections_backups),
            navigation = { TopBarBackButton(onClick = actions.onBack) },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            ScreenState(
                state = uiState.status,
                errorTitle = stringResource(Res.string.common_settings_backups_load_failed),
                onRetry = actions.onRefresh,
                skeleton = { BackupsSkeleton() },
                timeZone = timeZone,
            ) { status ->
                RefreshableLists(onRefresh = actions.onRefresh) {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize().testTag("backups-list"),
                        contentPadding =
                            PaddingValues(
                                start = NhaSpacing.space4,
                                top = NhaSpacing.space4,
                                end = NhaSpacing.space4,
                                bottom = NhaSpacing.space4 + WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding(),
                            ),
                        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
                    ) {
                        status.failing?.let { failing ->
                            item(key = "failing") { FailingAlert(failing) }
                        }
                        item(key = "intro") {
                            Text(
                                text = stringResource(Res.string.common_settings_backups_intro),
                                style = NhaTheme.typography.bodySm,
                                color = NhaTheme.colors.mutedForeground,
                            )
                        }
                        item(key = "on-server") {
                            OnTheServer(status, uiState.backingUp, uiState.backUpNowError, actions.onBackUpNow, timeZone)
                        }
                        item(key = "off-server") { OffTheServer(status, timeZone) }
                        item(key = "data-volume") { DataVolumeCard(status.dataVolume) }
                    }
                }
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
}

/** 15.5: the daily backup of a day failed, and what to do about it. */
@Composable
private fun FailingAlert(failing: BackupFailing) {
    Alert(
        title = stringResource(Res.string.common_settings_backups_failing_title, longDate(failing.day)),
        text = stringResource(failingText(failing.context)),
        variant = AlertVariant.Danger,
        modifier = Modifier.fillMaxWidth().testTag("backups-failing"),
    )
}

private fun failingText(context: BackupFailedContext): StringResource =
    when (context) {
        BackupFailedContext.TargetMissing -> Res.string.common_settings_backups_failing_target_missing
        BackupFailedContext.NotMounted -> Res.string.common_settings_backups_failing_not_mounted
        BackupFailedContext.NotWritable -> Res.string.common_settings_backups_failing_not_writable
        BackupFailedContext.OutOfSpace -> Res.string.common_settings_backups_failing_out_of_space
        BackupFailedContext.SnapshotFailed -> Res.string.common_settings_backups_failing_snapshot_failed
    }

@Composable
private fun OnTheServer(
    status: BackupStatus,
    backingUp: Boolean,
    error: BackUpNowError?,
    onBackUpNow: () -> Unit,
    timeZone: TimeZone,
) {
    val language = Locale.current.language
    val lastSnapshot = status.lastSnapshot
    val nextRunAt = status.nextRunAt
    ServerSettingsCard(
        icon = Res.drawable.ic_server,
        title = stringResource(Res.string.common_settings_backups_on_server_title),
        modifier = Modifier.testTag("backups-on-server"),
    ) {
        DescriptionList(
            listOf(
                Description(stringResource(Res.string.common_settings_backups_on_server_last_snapshot)) {
                    if (lastSnapshot == null) {
                        ValueText(stringResource(Res.string.common_settings_backups_none))
                    } else {
                        val moment = moment(lastSnapshot.at, timeZone)
                        OutcomeValue(
                            text =
                                lastSnapshot.bytes?.let {
                                    stringResource(Res.string.common_settings_backups_moment_and_size, moment, formatBytes(it, language))
                                } ?: moment,
                            outcome = lastSnapshot.outcome,
                            reason = lastSnapshot.reason,
                        )
                    }
                },
                Description(stringResource(Res.string.common_settings_backups_on_server_next_run)) {
                    ValueText(
                        nextRunAt?.let { moment(it, timeZone) }
                            ?: stringResource(Res.string.common_settings_backups_on_server_not_scheduled),
                    )
                },
            ),
        )
        Button(
            text =
                stringResource(
                    if (backingUp) {
                        Res.string.common_settings_backups_back_up_now_running
                    } else {
                        Res.string.common_settings_backups_back_up_now_button
                    },
                ),
            onClick = onBackUpNow,
            variant = ButtonVariant.Secondary,
            leadingIcon = Res.drawable.ic_archive,
            loading = backingUp,
            modifier = Modifier.testTag("back-up-now"),
        )
        if (error != null) BackUpNowAlert(error)
        KeptSnapshots(status.snapshots, status.installMethod, timeZone)
    }
}

/** Why Back up now failed, as the web's alert under the button says it. */
@Composable
private fun BackUpNowAlert(error: BackUpNowError) {
    val text =
        when (error) {
            BackUpNowError.Busy -> {
                Res.string.common_settings_backups_back_up_now_busy
            }

            BackUpNowError.Failed -> {
                Res.string.common_settings_backups_back_up_now_failed
            }

            is BackUpNowError.Other -> {
                otherErrorText(error.cause)
            }
        }
    Alert(
        text = stringResource(text),
        variant = if (error == BackUpNowError.Busy) AlertVariant.Warning else AlertVariant.Danger,
        modifier = Modifier.fillMaxWidth().testTag("back-up-now-error"),
    )
}

/** Any other failure: the server refused, or couldn't be reached. */
private fun otherErrorText(cause: Exception): StringResource =
    if (cause is ApiProblemException) Res.string.common_errors_generic else Res.string.common_server_unreachable

/** Each kept snapshot with its kind, when it was taken and its size, and the command that restores it. */
@Composable
private fun KeptSnapshots(
    snapshots: List<Snapshot>,
    installMethod: InstallMethod,
    timeZone: TimeZone,
) {
    val language = Locale.current.language
    SettingsSubSection {
        Text(
            text = stringResource(Res.string.common_settings_backups_on_server_kept),
            style = NhaTheme.typography.label,
            color = NhaTheme.colors.foreground,
            modifier = Modifier.semantics { heading() },
        )
        if (snapshots.isEmpty()) {
            MutedText(stringResource(Res.string.common_settings_backups_on_server_none_kept))
        } else {
            MutedText(stringResource(Res.string.common_settings_backups_on_server_restore_hint))
            snapshots.forEach { snapshot ->
                Column(
                    modifier = Modifier.fillMaxWidth().testTag("snapshot-${snapshot.name}"),
                    verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
                ) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Badge(text = stringResource(kindText(snapshot.kind)))
                        Text(
                            text =
                                stringResource(
                                    Res.string.common_settings_backups_moment_and_size,
                                    moment(snapshot.takenAt, timeZone),
                                    formatBytes(snapshot.bytes, language),
                                ),
                            style = NhaTheme.typography.bodySm,
                            color = NhaTheme.colors.foreground,
                        )
                    }
                    BackupCommand(restoreCommand(installMethod, snapshot.path))
                }
            }
        }
    }
}

private fun kindText(kind: SnapshotKind): StringResource =
    when (kind) {
        SnapshotKind.Daily -> Res.string.common_settings_backups_kind_daily
        SnapshotKind.Manual -> Res.string.common_settings_backups_kind_manual
        SnapshotKind.PreUpdate -> Res.string.common_settings_backups_kind_pre_update
        SnapshotKind.PreRestore -> Res.string.common_settings_backups_kind_pre_restore
    }

@Composable
private fun OffTheServer(
    status: BackupStatus,
    timeZone: TimeZone,
) {
    val language = Locale.current.language
    val target = status.target
    val lastArchive = status.lastArchive
    ServerSettingsCard(
        icon = Res.drawable.ic_hard_drive,
        title = stringResource(Res.string.common_settings_backups_off_server_title),
        modifier = Modifier.testTag("backups-off-server"),
    ) {
        val rows =
            buildList {
                add(
                    Description(stringResource(Res.string.common_settings_backups_off_server_folder)) {
                        if (target == null) {
                            ValueText(stringResource(Res.string.common_settings_backups_off_server_not_set))
                        } else {
                            Text(text = target.folder, style = NhaTheme.typography.mono, color = NhaTheme.colors.foreground)
                        }
                    },
                )
                if (target != null) {
                    add(
                        Description(stringResource(Res.string.common_settings_backups_off_server_free_space)) {
                            ValueText(
                                target.freeBytes?.let { formatBytes(it, language) }
                                    ?: stringResource(Res.string.common_settings_backups_unknown),
                            )
                        },
                    )
                }
                add(
                    Description(stringResource(Res.string.common_settings_backups_off_server_last_copy)) {
                        if (lastArchive == null) {
                            ValueText(stringResource(Res.string.common_settings_backups_none))
                        } else {
                            OutcomeValue(
                                text = moment(lastArchive.at, timeZone),
                                outcome = lastArchive.outcome,
                                reason = lastArchive.reason?.let { reason -> archiveReasonText(reason) },
                            )
                        }
                    },
                )
            }
        DescriptionList(rows)
        if (target == null) {
            SettingsSubSection {
                MutedText(
                    stringResource(
                        if (status.installMethod == InstallMethod.Container) {
                            Res.string.common_settings_backups_off_server_set_in_container
                        } else {
                            Res.string.common_settings_backups_off_server_set_with_script
                        },
                    ),
                )
                BackupCommand(backupTargetCommand(status.installMethod))
            }
        }
    }
}

/** An archive's reason: a target problem in the admin's language, any other as the server wrote it. */
@Composable
private fun archiveReasonText(reason: String): String {
    val text =
        when (archiveReasonContext(reason)) {
            BackupFailedContext.TargetMissing -> Res.string.common_settings_backups_archive_reason_target_missing
            BackupFailedContext.NotMounted -> Res.string.common_settings_backups_archive_reason_not_mounted
            BackupFailedContext.NotWritable -> Res.string.common_settings_backups_archive_reason_not_writable
            BackupFailedContext.OutOfSpace -> Res.string.common_settings_backups_archive_reason_out_of_space
            BackupFailedContext.SnapshotFailed, null -> null
        }
    return text?.let { stringResource(it) } ?: reason
}

/** Free space on the data volume, with the reserve uploads must leave, and an alert while below it. */
@Composable
private fun DataVolumeCard(dataVolume: DataVolume) {
    val language = Locale.current.language
    ServerSettingsCard(
        icon = Res.drawable.ic_folder,
        title = stringResource(Res.string.common_settings_backups_data_volume_title),
        modifier = Modifier.testTag("backups-data-volume"),
    ) {
        DescriptionList(
            listOf(
                Description(stringResource(Res.string.common_settings_backups_data_volume_free)) {
                    ValueText(
                        dataVolume.freeBytes?.let { formatBytes(it, language) }
                            ?: stringResource(Res.string.common_settings_backups_unknown),
                    )
                },
                Description(stringResource(Res.string.common_settings_backups_data_volume_reserve)) {
                    ValueText(formatBytes(dataVolume.reserveBytes, language))
                },
            ),
        )
        if (dataVolume.belowReserve) {
            Alert(
                text = stringResource(Res.string.common_settings_backups_data_volume_below_reserve),
                variant = AlertVariant.Warning,
                modifier = Modifier.fillMaxWidth().testTag("below-reserve"),
            )
        }
    }
}

/** A value with how it went: [text], its outcome Badge beside it, and the [reason] under them. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun OutcomeValue(
    text: String,
    outcome: BackupOutcome,
    reason: String?,
) {
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
            itemVerticalAlignment = Alignment.CenterVertically,
        ) {
            ValueText(text)
            OutcomeBadge(outcome)
        }
        if (reason != null) MutedText(reason)
    }
}

@Composable
private fun OutcomeBadge(outcome: BackupOutcome) {
    val (text, tone) =
        when (outcome) {
            BackupOutcome.Ok -> Res.string.common_settings_backups_outcome_ok to BadgeTone.Success
            BackupOutcome.Failed -> Res.string.common_settings_backups_outcome_failed to BadgeTone.Danger
            BackupOutcome.Skipped -> Res.string.common_settings_backups_outcome_skipped to BadgeTone.Warning
        }
    Badge(text = stringResource(text), tone = tone)
}

/** A server command to copy, with its Copy button in the web's words. */
@Composable
private fun BackupCommand(command: String) {
    CommandField(
        command = command,
        copyLabel = stringResource(Res.string.common_settings_backups_copy_command),
        copiedLabel = stringResource(Res.string.common_settings_backups_copied),
        copyFailedText = stringResource(Res.string.common_settings_backups_copy_failed),
        modifier = Modifier.fillMaxWidth(),
    )
}

/** The intro and the three cards' outlines, while the backups first load (design 11.1). */
@Composable
private fun BackupsSkeleton() {
    SkeletonGroup(contentDescription = stringResource(Res.string.common_settings_sections_backups)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4).testTag("backups-skeleton"),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space4))
            Skeleton(modifier = Modifier.fillMaxWidth(INTRO_END_WIDTH).height(NhaSpacing.space4))
            SKELETON_ROWS.forEach { rows ->
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
                        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
                    ) {
                        Skeleton(modifier = Modifier.fillMaxWidth(TITLE_WIDTH).height(SKELETON_LINE))
                        repeat(rows) {
                            Skeleton(modifier = Modifier.fillMaxWidth(ROW_WIDTH).height(NhaSpacing.space3))
                        }
                    }
                }
            }
        }
    }
}

private val SKELETON_LINE: Dp = NhaSpacing.space5
private val SKELETON_ROWS = listOf(3, 3, 2)
private const val INTRO_END_WIDTH = 0.6f
private const val TITLE_WIDTH = 0.4f
private const val ROW_WIDTH = 0.8f
