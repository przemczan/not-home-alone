package com.nothomealone.settings.updates

import com.nothomealone.ui.components.WorkStepState
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

class UpdateStepsTest {
    private val run =
        UpdateRun(
            requestId = "r-1",
            fromVersion = "1.6.0",
            toVersion = "1.7.0",
            state = UpdateRunState.Failed,
            step = UpdateRunStep.Checking,
            reason = UpdateRunReason.BadSignature,
            startedAt = Instant.parse("2026-12-18T09:01:00Z"),
            finishedAt = Instant.parse("2026-12-18T09:06:00Z"),
        )

    @Test
    fun marksTheStepARunIsAt() {
        assertEquals(
            listOf(
                RunStepState(UpdateRunStep.Building, WorkStepState.Done),
                RunStepState(UpdateRunStep.Checking, WorkStepState.Done),
                RunStepState(UpdateRunStep.BackingUp, WorkStepState.Now),
                RunStepState(UpdateRunStep.Installing, WorkStepState.Next),
                RunStepState(UpdateRunStep.Restarting, WorkStepState.Next),
            ),
            stepsAt(UpdateRunStep.BackingUp, git = true),
        )
        assertEquals(RunStepState(UpdateRunStep.RollingBack, WorkStepState.Now), stepsAt(UpdateRunStep.RollingBack, git = false).last())
    }

    @Test
    fun endsAFailedRunAtTheStepThatFailed() {
        assertEquals(
            listOf(RunStepState(UpdateRunStep.Downloading, WorkStepState.Done), RunStepState(UpdateRunStep.Checking, WorkStepState.Failed)),
            stepsOf(run, git = false),
        )
    }

    @Test
    fun aRolledBackRunFailedToInstallOrToRestart() {
        fun failedStep(reason: UpdateRunReason): UpdateRunStep {
            val steps = stepsOf(run.copy(state = UpdateRunState.RolledBack, step = UpdateRunStep.RollingBack, reason = reason), git = false)
            assertEquals(RunStepState(UpdateRunStep.RollingBack, WorkStepState.Done), steps.last())
            return steps.single { it.state == WorkStepState.Failed }.step
        }
        assertEquals(UpdateRunStep.Installing, failedStep(UpdateRunReason.InstallFailed))
        assertEquals(UpdateRunStep.Restarting, failedStep(UpdateRunReason.Unhealthy))
    }
}
