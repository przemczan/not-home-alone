package com.nothomealone.settings.backups

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.intl.Locale
import com.nothomealone.chat.upload.formatBytes
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_settings_backups_data_volume_free
import com.nothomealone.resources.common_settings_backups_data_volume_title
import com.nothomealone.resources.common_settings_backups_kind_daily
import com.nothomealone.resources.common_settings_backups_kind_manual
import com.nothomealone.resources.common_settings_backups_kind_pre_restore
import com.nothomealone.resources.common_settings_backups_kind_pre_update
import com.nothomealone.resources.common_settings_backups_mobile_empty_text
import com.nothomealone.resources.common_settings_backups_mobile_empty_text_now
import com.nothomealone.resources.common_settings_backups_mobile_empty_title
import com.nothomealone.resources.common_settings_backups_mobile_free
import com.nothomealone.resources.common_settings_backups_mobile_last_copy_failed
import com.nothomealone.resources.common_settings_backups_mobile_next_at
import com.nothomealone.resources.common_settings_backups_mobile_now
import com.nothomealone.resources.common_settings_backups_mobile_reserve
import com.nothomealone.resources.common_settings_backups_mobile_set_folder
import com.nothomealone.resources.common_settings_backups_mobile_set_folder_text
import com.nothomealone.resources.common_settings_backups_mobile_take_snapshot
import com.nothomealone.resources.common_settings_backups_off_server_title
import com.nothomealone.resources.common_settings_backups_on_server_not_scheduled
import com.nothomealone.resources.common_settings_backups_on_server_title
import com.nothomealone.resources.common_settings_backups_unknown
import com.nothomealone.resources.common_settings_sections_backups
import com.nothomealone.resources.ic_database
import com.nothomealone.resources.ic_database_backup
import com.nothomealone.resources.ic_hard_drive
import com.nothomealone.resources.ic_server
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.dayTitle
import com.nothomealone.states.clockTime
import com.nothomealone.ui.components.EmptyMessage
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SectionMoreRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SettingRow
import com.nothomealone.ui.components.WarningRow
import com.nothomealone.ui.components.WorkStepRow
import com.nothomealone.ui.components.WorkStepState
import com.nothomealone.ui.components.largeText
import com.nothomealone.ui.components.sectionRows
import com.nothomealone.ui.theme.NhaSpacing
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** What is wrong, the backup going on, the folder off the server, the snapshots kept and the room left, in this order. */
@Composable
internal fun BackupsList(
    status: BackupStatus,
    uiState: BackupsUiState,
    clock: PhoneClock,
    padding: PaddingValues,
    onOpen: (OpenedBackups) -> Unit,
) {
    val scroll = rememberScrollState()
    // Why a tap in the dock did nothing is said at the top.
    LaunchedEffect(uiState.backUpNowError) { if (uiState.backUpNowError != null) scroll.animateScrollTo(0) }
    Column(modifier = Modifier.fillMaxSize().verticalScroll(scroll).padding(padding)) {
        BackupWarnings(status, uiState.backUpNowError, onOpenFolder = { onOpen(OpenedBackups.Folder) })
        if (uiState.backingUp) {
            SectionTitle(stringResource(Res.string.common_settings_backups_mobile_now))
            WorkStepRow(title = stringResource(Res.string.common_settings_backups_mobile_take_snapshot), state = WorkStepState.Now)
        } else if (status.snapshots.isEmpty()) {
            NoBackupsYet(status.nextRunAt, clock)
        }
        OffTheServer(status, onOpen = { onOpen(OpenedBackups.Folder) })
        if (status.snapshots.isNotEmpty()) KeptSnapshots(status, clock, onOpen = { onOpen(OpenedBackups.Kept(it)) })
        FreeSpace(status.dataVolume)
    }
}

@Composable
private fun NoBackupsYet(
    nextRunAt: Instant?,
    clock: PhoneClock,
) = EmptyMessage(
    icon = Res.drawable.ic_database_backup,
    title = stringResource(Res.string.common_settings_backups_mobile_empty_title),
    text =
        nextRunAt?.let { stringResource(Res.string.common_settings_backups_mobile_empty_text, clockTime(it, clock.zone)) }
            ?: stringResource(Res.string.common_settings_backups_mobile_empty_text_now),
    roomAbove = NhaSpacing.space10,
)

@Composable
private fun OffTheServer(
    status: BackupStatus,
    onOpen: () -> Unit,
) {
    SectionTitle(stringResource(Res.string.common_settings_backups_off_server_title))
    val target = status.target
    if (target == null) {
        WarningRow(
            title = stringResource(Res.string.common_settings_backups_mobile_set_folder),
            text = stringResource(Res.string.common_settings_backups_mobile_set_folder_text),
            icon = Res.drawable.ic_hard_drive,
            onClick = onOpen,
        )
    } else {
        val language = Locale.current.language
        val copyFailed = status.lastArchive != null && status.lastArchive.outcome != BackupOutcome.Ok
        SettingRow(
            text = target.folder,
            icon = Res.drawable.ic_hard_drive,
            supporting =
                if (copyFailed) {
                    stringResource(Res.string.common_settings_backups_mobile_last_copy_failed)
                } else {
                    target.freeBytes?.let { stringResource(Res.string.common_settings_backups_mobile_free, formatBytes(it, language)) }
                },
            onClick = onOpen,
        )
    }
}

@Composable
private fun KeptSnapshots(
    status: BackupStatus,
    clock: PhoneClock,
    onOpen: (Snapshot) -> Unit,
) {
    var expanded by rememberSaveable { mutableStateOf(false) }
    val shown = status.snapshots.sectionRows(expanded)
    val language = Locale.current.language
    SectionTitle(
        title = stringResource(Res.string.common_settings_backups_on_server_title),
        value =
            status.nextRunAt?.let { stringResource(Res.string.common_settings_backups_mobile_next_at, clockTime(it, clock.zone)) }
                ?: stringResource(Res.string.common_settings_backups_on_server_not_scheduled),
    )
    shown.forEach { snapshot ->
        ScreenRow(
            title = dayTitle(snapshot.takenAt, clock),
            supporting = timeAndKind(snapshot, clock),
            value = formatBytes(snapshot.bytes, language),
            lead = { LeadTile(Res.drawable.ic_database) },
            onClick = { onOpen(snapshot) },
            wrap = largeText,
        )
    }
    if (shown.size < status.snapshots.size) {
        SectionMoreRow(
            hidden = status.snapshots.size - shown.size,
            section = stringResource(Res.string.common_settings_sections_backups),
            onClick = { expanded = true },
        )
    }
}

/** "03:00 · Daily". */
@Composable
internal fun timeAndKind(
    snapshot: Snapshot,
    clock: PhoneClock,
): String {
    val kind =
        when (snapshot.kind) {
            SnapshotKind.Daily -> Res.string.common_settings_backups_kind_daily
            SnapshotKind.Manual -> Res.string.common_settings_backups_kind_manual
            SnapshotKind.PreUpdate -> Res.string.common_settings_backups_kind_pre_update
            SnapshotKind.PreRestore -> Res.string.common_settings_backups_kind_pre_restore
        }
    return "${clockTime(snapshot.takenAt, clock.zone)} · ${stringResource(kind)}"
}

/** The room left where the server keeps its data, and what it keeps free. */
@Composable
private fun FreeSpace(dataVolume: DataVolume) {
    val language = Locale.current.language
    SectionTitle(stringResource(Res.string.common_settings_backups_data_volume_title))
    SettingRow(
        text = stringResource(Res.string.common_settings_backups_data_volume_free),
        icon = Res.drawable.ic_server,
        supporting = stringResource(Res.string.common_settings_backups_mobile_reserve, formatBytes(dataVolume.reserveBytes, language)),
        value = dataVolume.freeBytes?.let { formatBytes(it, language) } ?: stringResource(Res.string.common_settings_backups_unknown),
    )
}
