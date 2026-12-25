package com.nothomealone.settings.backups

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_day_at_time
import com.nothomealone.resources.accounts_settings_mobile_last_backup_failed
import com.nothomealone.resources.common_settings_backups_back_up_now_button
import com.nothomealone.resources.common_settings_backups_back_up_now_done
import com.nothomealone.resources.common_settings_backups_mobile_backing_up
import com.nothomealone.resources.common_settings_backups_mobile_can_leave
import com.nothomealone.resources.common_settings_backups_mobile_copy_failed_last_night
import com.nothomealone.resources.common_settings_backups_mobile_copy_failed_on
import com.nothomealone.resources.common_settings_backups_mobile_failed_last_night
import com.nothomealone.resources.common_settings_backups_mobile_failed_on
import com.nothomealone.resources.common_settings_backups_mobile_first_at
import com.nothomealone.resources.common_settings_backups_mobile_getting
import com.nothomealone.resources.common_settings_backups_mobile_not_loaded
import com.nothomealone.resources.common_settings_backups_mobile_offline
import com.nothomealone.resources.common_settings_backups_none
import com.nothomealone.resources.common_settings_sections_backups
import com.nothomealone.resources.ic_database_backup
import com.nothomealone.resources.mobile_notifications_day_and_month
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.dayTitle
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.states.clockTime
import com.nothomealone.states.loadErrorReason
import com.nothomealone.today.monthName
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockGettingRow
import com.nothomealone.ui.components.DockWorkingRow
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.StatusDot
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * Backups, pushed from Settings: [BackupsContent] wired to [viewModel], its notices shown as snackbars. No live event says
 * the backups changed, so coming back to the screen loads them again.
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
            BackupsActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onBackUpNow = viewModel::backUpNow,
            ),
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

/** What is open in the dock's panel. */
internal sealed interface OpenedBackups {
    data object Folder : OpenedBackups

    data class Kept(
        val snapshot: Snapshot,
    ) : OpenedBackups
}

/**
 * Backups as drawn from [uiState]: whether the last one worked in the status line, what is wrong first, then the folder off
 * the server and the snapshots kept on it, each opening the command that changes it or puts it back.
 */
@Composable
internal fun BackupsContent(
    uiState: BackupsUiState,
    actions: BackupsActions,
    snackbar: SnackbarHostState,
    clock: PhoneClock = PhoneClock(),
) {
    var opened by remember { mutableStateOf<OpenedBackups?>(null) }
    ScreenLayout(
        title = stringResource(Res.string.common_settings_sections_backups),
        status = backupsStatus(uiState, clock),
        onBack = actions.onBack,
        dock = { dock ->
            val status = (uiState.status as? LoadState.Content)?.data
            Dock(
                state = dock,
                snackbar = snackbar,
                panel = if (status == null) null else openedPanel(opened, status, clock, onClose = { opened = null }),
            ) {
                BackupsDockRow(uiState, actions)
            }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            when (val loaded = uiState.status) {
                LoadState.Loading -> {
                    ScreenLoading(padding)
                }

                is LoadState.Error -> {
                    ScreenMessage(
                        icon = Res.drawable.ic_database_backup,
                        title = stringResource(Res.string.common_settings_backups_mobile_not_loaded),
                        text = stringResource(loadErrorReason(loaded.cause)),
                        padding = padding,
                    )
                }

                is LoadState.Content -> {
                    BackupsList(loaded.data, uiState, clock, padding, onOpen = { opened = it })
                }
            }
        }
    }
}

@Composable
private fun BackupsDockRow(
    uiState: BackupsUiState,
    actions: BackupsActions,
) {
    when {
        uiState.backingUp -> {
            DockWorkingRow(stringResource(Res.string.common_settings_backups_mobile_can_leave))
        }

        uiState.status == LoadState.Loading -> {
            DockGettingRow(Res.string.common_settings_backups_mobile_getting)
        }

        uiState.status is LoadState.Error -> {
            TryAgainRow(actions.onRefresh)
        }

        else -> {
            DockButtonRow(
                text =
                    stringResource(
                        if (uiState.offline) {
                            Res.string.common_settings_backups_mobile_offline
                        } else {
                            Res.string.common_settings_backups_back_up_now_button
                        },
                    ),
                icon = Res.drawable.ic_database_backup,
                onClick = actions.onBackUpNow,
                enabled = !uiState.offline,
            )
        }
    }
}

/** Did it work? The last backup's moment, or that it failed. */
@Composable
private fun backupsStatus(
    uiState: BackupsUiState,
    clock: PhoneClock,
): ScreenStatus =
    if (uiState.backingUp) {
        ScreenStatus(stringResource(Res.string.common_settings_backups_mobile_backing_up), StatusDot.Live)
    } else {
        loadedStatus(uiState.status, uiState.offline, clock.zone, Res.string.common_settings_backups_mobile_getting) { status ->
            val last = status.lastSnapshot
            when {
                status.failing != null -> {
                    ScreenStatus(failedText(status.failing, clock), StatusDot.Warning)
                }

                last == null -> {
                    ScreenStatus(
                        status.nextRunAt?.let {
                            stringResource(Res.string.common_settings_backups_mobile_first_at, clockTime(it, clock.zone))
                        } ?: stringResource(Res.string.common_settings_backups_none),
                    )
                }

                last.outcome == BackupOutcome.Failed -> {
                    ScreenStatus(stringResource(Res.string.accounts_settings_mobile_last_backup_failed), StatusDot.Warning)
                }

                else -> {
                    val time = clockTime(last.at, clock.zone)
                    ScreenStatus(stringResource(Res.string.accounts_settings_mobile_day_at_time, dayTitle(last.at, clock), time))
                }
            }
        }
    }

@Composable
private fun failedText(
    failing: BackupFailing,
    clock: PhoneClock,
): String =
    if (failing.day == clock.today) {
        stringResource(
            if (failing.onlyCopy) {
                Res.string.common_settings_backups_mobile_copy_failed_last_night
            } else {
                Res.string.common_settings_backups_mobile_failed_last_night
            },
        )
    } else {
        val month = stringResource(monthName(failing.day.month))
        val day = stringResource(Res.string.mobile_notifications_day_and_month, failing.day.day.toString(), month)
        stringResource(
            if (failing.onlyCopy) {
                Res.string.common_settings_backups_mobile_copy_failed_on
            } else {
                Res.string.common_settings_backups_mobile_failed_on
            },
            day,
        )
    }
