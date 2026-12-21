package com.nothomealone.settings.updates

/*
 * The server commands Settings › Updates hands the admin to copy, as the web's
 * apps/web/src/surfaces/settings/update-commands.ts writes them
 * (docs/installation/decisions/0014-updates-screen.md): the install script's `nothomealone` wrapper, its one-liner,
 * or Compose for the container. The phone never runs them.
 */

/** Switches updating from Settings back on (docs/installation/decisions/0005-helper-service.md). */
const val UPDATE_FROM_UI_ON = "sudo nothomealone update-from-ui on"

/** Finishes an interrupted run: starts the version before again, or rolls back to it. */
const val UPDATE_RECOVER = "sudo nothomealone update-recover"

/** Pulls the image on the Compose file's tag track. */
const val COMPOSE_PULL = "docker compose pull"

/** Starts the service again on the image just pulled. */
const val COMPOSE_UP = "docker compose up -d"

/** The install script's one-liner, which upgrades an install in place to the latest release of [repository], `owner/name`. */
fun oneLiner(repository: String): String = "curl -fsSL https://github.com/$repository/releases/latest/download/install.sh | sudo bash"

/** The steps a run goes through when it succeeds, in order; rolling back is outside them. */
const val UPDATE_STEP_COUNT = 5

/**
 * The step's number, from 1 to [UPDATE_STEP_COUNT], or null for rolling back, which no successful run takes; building,
 * in git mode, stands where downloading does.
 */
fun stepIndex(step: UpdateRunStep): Int? =
    when (step) {
        UpdateRunStep.Downloading, UpdateRunStep.Building -> 1
        UpdateRunStep.Checking -> 2
        UpdateRunStep.BackingUp -> 3
        UpdateRunStep.Installing -> 4
        UpdateRunStep.Restarting -> 5
        UpdateRunStep.RollingBack -> null
    }
