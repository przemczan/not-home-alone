package com.nothomealone.settings.updates

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_settings_backups_mobile_backing_up
import com.nothomealone.resources.common_settings_updates_mobile_step_back_up
import com.nothomealone.resources.common_settings_updates_mobile_step_build
import com.nothomealone.resources.common_settings_updates_mobile_step_check
import com.nothomealone.resources.common_settings_updates_mobile_step_download
import com.nothomealone.resources.common_settings_updates_mobile_step_install
import com.nothomealone.resources.common_settings_updates_mobile_step_put_back
import com.nothomealone.resources.common_settings_updates_mobile_step_restart
import com.nothomealone.resources.common_settings_updates_step_building
import com.nothomealone.resources.common_settings_updates_step_checking
import com.nothomealone.resources.common_settings_updates_step_downloading
import com.nothomealone.resources.common_settings_updates_step_installing
import com.nothomealone.resources.common_settings_updates_step_restarting
import com.nothomealone.resources.common_settings_updates_step_rolling_back
import com.nothomealone.ui.components.WorkStepRow
import com.nothomealone.ui.components.WorkStepState
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** One step of a run and how far it is. */
internal data class RunStepState(
    val step: UpdateRunStep,
    val state: WorkStepState,
)

/** The steps of a run going on at [step]. Rolling back takes the place of those that didn't come. */
internal fun stepsAt(
    step: UpdateRunStep,
    git: Boolean,
): List<RunStepState> {
    val steps = successfulSteps(git || step == UpdateRunStep.Building)
    val index = steps.indexOf(step)
    if (index < 0) {
        return steps.take(steps.indexOf(UpdateRunStep.Installing)).map { RunStepState(it, WorkStepState.Done) } +
            RunStepState(step, WorkStepState.Now)
    }
    return steps.mapIndexed { position, each ->
        val state =
            when {
                position < index -> WorkStepState.Done
                position == index -> WorkStepState.Now
                else -> WorkStepState.Next
            }
        RunStepState(each, state)
    }
}

/** The steps of a run that didn't work: up to the one that failed and, once it changed the server, putting the version before back. */
internal fun stepsOf(
    run: UpdateRun,
    git: Boolean,
): List<RunStepState> {
    if (run.state == UpdateRunState.RolledBack) {
        val failed = if (run.reason == UpdateRunReason.InstallFailed) UpdateRunStep.Installing else UpdateRunStep.Restarting
        val before = listOf(UpdateRunStep.BackingUp, UpdateRunStep.Installing).filter { it != failed }
        return before.map { RunStepState(it, WorkStepState.Done) } +
            RunStepState(failed, WorkStepState.Failed) +
            RunStepState(UpdateRunStep.RollingBack, WorkStepState.Done)
    }
    val steps = successfulSteps(git || run.step == UpdateRunStep.Building)
    return steps.take(steps.indexOf(run.step).coerceAtLeast(0)).map { RunStepState(it, WorkStepState.Done) } +
        RunStepState(run.step, WorkStepState.Failed)
}

/** In git mode the server builds the branch where it downloads a release. */
private fun successfulSteps(git: Boolean): List<UpdateRunStep> =
    listOf(
        if (git) UpdateRunStep.Building else UpdateRunStep.Downloading,
        UpdateRunStep.Checking,
        UpdateRunStep.BackingUp,
        UpdateRunStep.Installing,
        UpdateRunStep.Restarting,
    )

@Composable
internal fun RunSteps(
    steps: List<RunStepState>,
    run: UpdateRun,
) = steps.forEach { (step, state) ->
    WorkStepRow(
        title = stepTitle(step, run),
        state = state,
        supporting = run.reason?.takeIf { state == WorkStepState.Failed }?.let { reasonText(it, run) },
    )
}

@Composable
private fun stepTitle(
    step: UpdateRunStep,
    run: UpdateRun,
): String =
    when (step) {
        UpdateRunStep.Downloading -> stringResource(Res.string.common_settings_updates_mobile_step_download)
        UpdateRunStep.Building -> stringResource(Res.string.common_settings_updates_mobile_step_build)
        UpdateRunStep.Checking -> stringResource(Res.string.common_settings_updates_mobile_step_check)
        UpdateRunStep.BackingUp -> stringResource(Res.string.common_settings_updates_mobile_step_back_up)
        UpdateRunStep.Installing -> stringResource(Res.string.common_settings_updates_mobile_step_install)
        UpdateRunStep.Restarting -> stringResource(Res.string.common_settings_updates_mobile_step_restart)
        UpdateRunStep.RollingBack -> stringResource(Res.string.common_settings_updates_mobile_step_put_back, run.fromVersion)
    }

/** What the run does now, for the status line. */
internal fun stepText(step: UpdateRunStep): StringResource =
    when (step) {
        UpdateRunStep.Downloading -> Res.string.common_settings_updates_step_downloading
        UpdateRunStep.Building -> Res.string.common_settings_updates_step_building
        UpdateRunStep.Checking -> Res.string.common_settings_updates_step_checking
        UpdateRunStep.BackingUp -> Res.string.common_settings_backups_mobile_backing_up
        UpdateRunStep.Installing -> Res.string.common_settings_updates_step_installing
        UpdateRunStep.Restarting -> Res.string.common_settings_updates_step_restarting
        UpdateRunStep.RollingBack -> Res.string.common_settings_updates_step_rolling_back
    }
