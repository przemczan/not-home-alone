package com.nothomealone.settings.backups

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_last_backup_failed
import com.nothomealone.resources.common_settings_backups_back_up_now_busy
import com.nothomealone.resources.common_settings_backups_back_up_now_failed
import com.nothomealone.resources.common_settings_backups_data_volume_below_reserve
import com.nothomealone.resources.common_settings_backups_failing_not_mounted
import com.nothomealone.resources.common_settings_backups_failing_not_writable
import com.nothomealone.resources.common_settings_backups_failing_out_of_space
import com.nothomealone.resources.common_settings_backups_failing_snapshot_failed
import com.nothomealone.resources.common_settings_backups_failing_target_missing
import com.nothomealone.resources.common_settings_backups_mobile_almost_full
import com.nothomealone.resources.common_settings_backups_mobile_folder_full
import com.nothomealone.resources.common_settings_backups_mobile_folder_gone
import com.nothomealone.resources.common_settings_backups_mobile_folder_not_mounted
import com.nothomealone.resources.common_settings_backups_mobile_folder_not_writable
import com.nothomealone.resources.common_settings_backups_mobile_not_made
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_triangle_alert
import com.nothomealone.settings.failureText
import com.nothomealone.ui.components.WarningRow
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** What is wrong and how to fix it, before anything else; what is wrong with the folder opens its command. */
@Composable
internal fun BackupWarnings(
    status: BackupStatus,
    error: BackUpNowError?,
    onOpenFolder: () -> Unit,
) {
    if (error != null) {
        WarningRow(
            title = stringResource(Res.string.common_settings_backups_mobile_not_made),
            text = stringResource(errorText(error)),
            icon = Res.drawable.ic_circle_alert,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
    }
    val failing = status.failing
    // The server's own words, such as "No space left on device".
    val reason = status.lastSnapshot?.takeIf { it.outcome == BackupOutcome.Failed }?.reason
    if (failing != null) {
        val (title, text) = failingTexts(failing.context)
        WarningRow(
            title = stringResource(title),
            text = listOfNotNull(stringResource(text), reason.takeUnless { failing.onlyCopy }).joinToString("\n"),
            icon = Res.drawable.ic_triangle_alert,
            onClick = onOpenFolder.takeIf { failing.onlyCopy },
        )
    } else if (status.lastSnapshot?.outcome == BackupOutcome.Failed) {
        WarningRow(
            title = stringResource(Res.string.accounts_settings_mobile_last_backup_failed),
            text = reason ?: stringResource(Res.string.common_settings_backups_back_up_now_failed),
            icon = Res.drawable.ic_triangle_alert,
        )
    }
    if (status.dataVolume.belowReserve) {
        WarningRow(
            title = stringResource(Res.string.common_settings_backups_mobile_almost_full),
            text = stringResource(Res.string.common_settings_backups_data_volume_below_reserve),
            icon = Res.drawable.ic_triangle_alert,
        )
    }
}

private fun errorText(error: BackUpNowError): StringResource =
    when (error) {
        BackUpNowError.Busy -> Res.string.common_settings_backups_back_up_now_busy
        BackUpNowError.Failed -> Res.string.common_settings_backups_back_up_now_failed
        is BackUpNowError.Other -> failureText(error.cause)
    }

private fun failingTexts(context: BackupFailedContext): Pair<StringResource, StringResource> =
    when (context) {
        BackupFailedContext.TargetMissing -> {
            Res.string.common_settings_backups_mobile_folder_gone to Res.string.common_settings_backups_failing_target_missing
        }

        BackupFailedContext.NotMounted -> {
            Res.string.common_settings_backups_mobile_folder_not_mounted to Res.string.common_settings_backups_failing_not_mounted
        }

        BackupFailedContext.NotWritable -> {
            Res.string.common_settings_backups_mobile_folder_not_writable to Res.string.common_settings_backups_failing_not_writable
        }

        BackupFailedContext.OutOfSpace -> {
            Res.string.common_settings_backups_mobile_folder_full to Res.string.common_settings_backups_failing_out_of_space
        }

        BackupFailedContext.SnapshotFailed -> {
            Res.string.common_settings_backups_mobile_not_made to Res.string.common_settings_backups_failing_snapshot_failed
        }
    }
