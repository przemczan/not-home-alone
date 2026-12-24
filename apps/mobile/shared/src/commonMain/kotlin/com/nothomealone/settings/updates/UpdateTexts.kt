package com.nothomealone.settings.updates

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_settings_updates_check_failure_bad_answer
import com.nothomealone.resources.common_settings_updates_check_failure_network
import com.nothomealone.resources.common_settings_updates_check_failure_rate_limited
import com.nothomealone.resources.common_settings_updates_check_off
import com.nothomealone.resources.common_settings_updates_check_rate_limited
import com.nothomealone.resources.common_settings_updates_check_rate_limited_soon
import com.nothomealone.resources.common_settings_updates_git_switch_failed
import com.nothomealone.resources.common_settings_updates_git_switch_failed_because
import com.nothomealone.resources.common_settings_updates_git_switch_in_progress
import com.nothomealone.resources.common_settings_updates_git_switch_main_migrations_missing
import com.nothomealone.resources.common_settings_updates_git_switch_migrations_missing
import com.nothomealone.resources.common_settings_updates_git_switch_unavailable
import com.nothomealone.resources.common_settings_updates_install_in_progress
import com.nothomealone.resources.common_settings_updates_install_not_latest
import com.nothomealone.resources.common_settings_updates_install_not_latest_commit
import com.nothomealone.resources.common_settings_updates_install_not_newer
import com.nothomealone.resources.common_settings_updates_install_same_commit
import com.nothomealone.resources.common_settings_updates_install_unavailable
import com.nothomealone.resources.common_settings_updates_reason_backup_failed
import com.nothomealone.resources.common_settings_updates_reason_bad_request
import com.nothomealone.resources.common_settings_updates_reason_bad_signature
import com.nothomealone.resources.common_settings_updates_reason_build_failed
import com.nothomealone.resources.common_settings_updates_reason_busy
import com.nothomealone.resources.common_settings_updates_reason_checksum_mismatch
import com.nothomealone.resources.common_settings_updates_reason_download_missing
import com.nothomealone.resources.common_settings_updates_reason_install_failed
import com.nothomealone.resources.common_settings_updates_reason_interrupted
import com.nothomealone.resources.common_settings_updates_reason_migrations_missing
import com.nothomealone.resources.common_settings_updates_reason_no_pinned_keys
import com.nothomealone.resources.common_settings_updates_reason_no_space
import com.nothomealone.resources.common_settings_updates_reason_not_newer
import com.nothomealone.resources.common_settings_updates_reason_rollback_failed
import com.nothomealone.resources.common_settings_updates_reason_rollback_unsafe
import com.nothomealone.resources.common_settings_updates_reason_same_commit
import com.nothomealone.resources.common_settings_updates_reason_start_failed
import com.nothomealone.resources.common_settings_updates_reason_switched_off
import com.nothomealone.resources.common_settings_updates_reason_too_large
import com.nothomealone.resources.common_settings_updates_reason_unhealthy
import com.nothomealone.resources.common_settings_updates_reason_unknown
import com.nothomealone.resources.common_settings_updates_reason_unsafe_archive
import com.nothomealone.resources.common_settings_updates_reason_wrong_architecture
import com.nothomealone.resources.common_settings_updates_state_failed
import com.nothomealone.resources.common_settings_updates_state_interrupted
import com.nothomealone.resources.common_settings_updates_state_rolled_back
import com.nothomealone.resources.common_settings_updates_state_running
import com.nothomealone.resources.common_settings_updates_state_succeeded
import com.nothomealone.settings.failureText
import com.nothomealone.states.clockTime
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** Why the run ended as it did. */
@Composable
internal fun reasonText(
    reason: UpdateRunReason,
    run: UpdateRun,
): String =
    when (reason) {
        UpdateRunReason.SwitchedOff -> stringResource(Res.string.common_settings_updates_reason_switched_off)
        UpdateRunReason.Busy -> stringResource(Res.string.common_settings_updates_reason_busy)
        UpdateRunReason.Interrupted -> stringResource(Res.string.common_settings_updates_reason_interrupted)
        UpdateRunReason.BadRequest -> stringResource(Res.string.common_settings_updates_reason_bad_request)
        UpdateRunReason.DownloadMissing -> stringResource(Res.string.common_settings_updates_reason_download_missing)
        UpdateRunReason.BuildFailed -> stringResource(Res.string.common_settings_updates_reason_build_failed)
        UpdateRunReason.TooLarge -> stringResource(Res.string.common_settings_updates_reason_too_large)
        UpdateRunReason.NoSpace -> stringResource(Res.string.common_settings_updates_reason_no_space)
        UpdateRunReason.NoPinnedKeys -> stringResource(Res.string.common_settings_updates_reason_no_pinned_keys)
        UpdateRunReason.BadSignature -> stringResource(Res.string.common_settings_updates_reason_bad_signature)
        UpdateRunReason.ChecksumMismatch -> stringResource(Res.string.common_settings_updates_reason_checksum_mismatch)
        UpdateRunReason.NotNewer -> stringResource(Res.string.common_settings_updates_reason_not_newer)
        UpdateRunReason.SameCommit -> stringResource(Res.string.common_settings_updates_reason_same_commit)
        UpdateRunReason.WrongArchitecture -> stringResource(Res.string.common_settings_updates_reason_wrong_architecture)
        UpdateRunReason.UnsafeArchive -> stringResource(Res.string.common_settings_updates_reason_unsafe_archive)
        UpdateRunReason.MigrationsMissing -> stringResource(Res.string.common_settings_updates_reason_migrations_missing, run.toVersion)
        UpdateRunReason.RollbackUnsafe -> stringResource(Res.string.common_settings_updates_reason_rollback_unsafe, run.fromVersion)
        UpdateRunReason.BackupFailed -> stringResource(Res.string.common_settings_updates_reason_backup_failed)
        UpdateRunReason.InstallFailed -> stringResource(Res.string.common_settings_updates_reason_install_failed)
        UpdateRunReason.StartFailed -> stringResource(Res.string.common_settings_updates_reason_start_failed)
        UpdateRunReason.Unhealthy -> stringResource(Res.string.common_settings_updates_reason_unhealthy)
        UpdateRunReason.RollbackFailed -> stringResource(Res.string.common_settings_updates_reason_rollback_failed)
        UpdateRunReason.Unknown -> stringResource(Res.string.common_settings_updates_reason_unknown)
    }

/** How the run ended, or that it goes on. */
internal fun stateText(state: UpdateRunState): StringResource =
    when (state) {
        UpdateRunState.Running -> Res.string.common_settings_updates_state_running
        UpdateRunState.Succeeded -> Res.string.common_settings_updates_state_succeeded
        UpdateRunState.RolledBack -> Res.string.common_settings_updates_state_rolled_back
        UpdateRunState.Failed -> Res.string.common_settings_updates_state_failed
        UpdateRunState.Interrupted -> Res.string.common_settings_updates_state_interrupted
    }

internal fun checkFailureText(failure: ReleaseCheckFailure): StringResource =
    when (failure) {
        ReleaseCheckFailure.Network -> Res.string.common_settings_updates_check_failure_network
        ReleaseCheckFailure.BadAnswer -> Res.string.common_settings_updates_check_failure_bad_answer
        ReleaseCheckFailure.RateLimited -> Res.string.common_settings_updates_check_failure_rate_limited
    }

/** Why Check now failed. */
@Composable
internal fun checkErrorText(
    error: CheckNowError,
    timeZone: TimeZone,
): String =
    when (error) {
        is CheckNowError.RateLimited -> {
            error.retryAt?.let { stringResource(Res.string.common_settings_updates_check_rate_limited, clockTime(it, timeZone)) }
                ?: stringResource(Res.string.common_settings_updates_check_rate_limited_soon)
        }

        CheckNowError.ChecksOff -> {
            stringResource(Res.string.common_settings_updates_check_off)
        }

        is CheckNowError.Other -> {
            stringResource(failureText(error.cause))
        }
    }

/** Why installing was refused. */
internal fun installErrorText(
    error: InstallError,
    git: Boolean,
): StringResource =
    when (error) {
        InstallError.InProgress -> {
            Res.string.common_settings_updates_install_in_progress
        }

        InstallError.NotNewer -> {
            Res.string.common_settings_updates_install_not_newer
        }

        InstallError.NotLatest -> {
            if (git) Res.string.common_settings_updates_install_not_latest_commit else Res.string.common_settings_updates_install_not_latest
        }

        InstallError.SameCommit -> {
            Res.string.common_settings_updates_install_same_commit
        }

        InstallError.Unavailable -> {
            Res.string.common_settings_updates_install_unavailable
        }

        is InstallError.Other -> {
            failureText(error.cause)
        }
    }

/** Why switching to the error's branch was refused. */
@Composable
internal fun switchErrorText(error: SwitchBranchError): String =
    when (val reason = error.reason) {
        SwitchBranchReason.MigrationsMissing -> {
            if (error.branch == MAIN_BRANCH) {
                stringResource(Res.string.common_settings_updates_git_switch_main_migrations_missing)
            } else {
                stringResource(Res.string.common_settings_updates_git_switch_migrations_missing, error.branch)
            }
        }

        is SwitchBranchReason.Failed -> {
            reason.detail?.let { stringResource(Res.string.common_settings_updates_git_switch_failed_because, it) }
                ?: stringResource(Res.string.common_settings_updates_git_switch_failed)
        }

        SwitchBranchReason.InProgress -> {
            stringResource(Res.string.common_settings_updates_git_switch_in_progress)
        }

        SwitchBranchReason.Unavailable -> {
            stringResource(Res.string.common_settings_updates_git_switch_unavailable)
        }

        is SwitchBranchReason.Other -> {
            stringResource(failureText(reason.cause))
        }
    }
