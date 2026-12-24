package com.nothomealone.settings.backups

import androidx.compose.runtime.Composable
import androidx.compose.ui.text.intl.Locale
import com.nothomealone.chat.upload.formatBytes
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_day_at_time
import com.nothomealone.resources.common_settings_backups_archive_reason_not_mounted
import com.nothomealone.resources.common_settings_backups_archive_reason_not_writable
import com.nothomealone.resources.common_settings_backups_archive_reason_out_of_space
import com.nothomealone.resources.common_settings_backups_archive_reason_target_missing
import com.nothomealone.resources.common_settings_backups_mobile_folder_text
import com.nothomealone.resources.common_settings_backups_mobile_folder_title
import com.nothomealone.resources.common_settings_backups_mobile_restore_text
import com.nothomealone.resources.common_settings_backups_mobile_set_folder
import com.nothomealone.resources.common_settings_backups_none
import com.nothomealone.resources.common_settings_backups_off_server_free_space
import com.nothomealone.resources.common_settings_backups_off_server_last_copy
import com.nothomealone.resources.common_settings_backups_off_server_set_in_container
import com.nothomealone.resources.common_settings_backups_off_server_set_with_script
import com.nothomealone.resources.common_settings_backups_outcome_failed
import com.nothomealone.resources.common_settings_backups_outcome_skipped
import com.nothomealone.resources.common_settings_backups_unknown
import com.nothomealone.resources.ic_hard_drive
import com.nothomealone.resources.ic_history
import com.nothomealone.settings.InstallMethod
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.dayTitle
import com.nothomealone.states.clockTime
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.commandPanel
import org.jetbrains.compose.resources.stringResource

@Composable
internal fun openedPanel(
    opened: OpenedBackups?,
    status: BackupStatus,
    clock: PhoneClock,
    onClose: () -> Unit,
): DockPanel? =
    when (opened) {
        null -> null
        OpenedBackups.Folder -> folderPanel(status, clock, onClose)
        is OpenedBackups.Kept -> snapshotPanel(opened.snapshot, status.installMethod, clock, onClose)
    }

/** Restoring runs on the server, so a snapshot gives its command. */
@Composable
private fun snapshotPanel(
    snapshot: Snapshot,
    installMethod: InstallMethod,
    clock: PhoneClock,
    onClose: () -> Unit,
): DockPanel =
    commandPanel(
        key = snapshot.name,
        title = dayTitle(snapshot.takenAt, clock),
        supporting = "${timeAndKind(snapshot, clock)} · ${formatBytes(snapshot.bytes, Locale.current.language)}",
        text = stringResource(Res.string.common_settings_backups_mobile_restore_text),
        command = restoreCommand(installMethod, snapshot.path),
        onClose = onClose,
    )

/** The folder off the server, how its last copy went, and the command that sets another; or the one that sets the first. */
@Composable
private fun folderPanel(
    status: BackupStatus,
    clock: PhoneClock,
    onClose: () -> Unit,
): DockPanel {
    val target = status.target
    if (target == null) {
        val container = status.installMethod == InstallMethod.Container
        return commandPanel(
            key = "set-folder",
            title = stringResource(Res.string.common_settings_backups_mobile_set_folder),
            text =
                stringResource(
                    if (container) {
                        Res.string.common_settings_backups_off_server_set_in_container
                    } else {
                        Res.string.common_settings_backups_off_server_set_with_script
                    },
                ),
            command = backupTargetCommand(status.installMethod),
            onClose = onClose,
        )
    }
    return commandPanel(
        key = "folder",
        title = stringResource(Res.string.common_settings_backups_mobile_folder_title),
        supporting = target.folder,
        text = stringResource(Res.string.common_settings_backups_mobile_folder_text),
        command = backupTargetCommand(status.installMethod, target.folder),
        onClose = onClose,
    ) {
        DetailRow(
            text =
                target.freeBytes?.let { formatBytes(it, Locale.current.language) }
                    ?: stringResource(Res.string.common_settings_backups_unknown),
            icon = Res.drawable.ic_hard_drive,
            supporting = stringResource(Res.string.common_settings_backups_off_server_free_space),
        )
        DetailRow(
            text =
                status.lastArchive?.let {
                    stringResource(Res.string.accounts_settings_mobile_day_at_time, dayTitle(it.at, clock), clockTime(it.at, clock.zone))
                } ?: stringResource(Res.string.common_settings_backups_none),
            icon = Res.drawable.ic_history,
            supporting =
                listOfNotNull(
                    stringResource(Res.string.common_settings_backups_off_server_last_copy),
                    status.lastArchive?.let { outcomeText(it) },
                ).joinToString(" · "),
        )
    }
}

/** How a copy that didn't work went, and why; null for one that did. */
@Composable
private fun outcomeText(archive: LastArchive): String? {
    val outcome =
        when (archive.outcome) {
            BackupOutcome.Ok -> return null
            BackupOutcome.Failed -> stringResource(Res.string.common_settings_backups_outcome_failed)
            BackupOutcome.Skipped -> stringResource(Res.string.common_settings_backups_outcome_skipped)
        }
    return listOfNotNull(outcome, archive.reason?.let { archiveReasonText(it) }).joinToString(" · ")
}

/** A problem with the folder in the admin's language, any other as the server wrote it. */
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
