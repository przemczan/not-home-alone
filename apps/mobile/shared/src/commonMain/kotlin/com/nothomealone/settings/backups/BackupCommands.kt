package com.nothomealone.settings.backups

import com.nothomealone.settings.InstallMethod

/*
 * The server commands Settings › Backups hands the admin to copy, as the web's
 * apps/web/src/surfaces/settings/backup-commands.ts writes them: the install script's `nothomealone` wrapper, or
 * the container's through Compose. The phone never runs them.
 */

/** The service's name in the Compose file, and the command inside its image. */
private const val COMPOSE_SERVICE = "nothomealone"

/** Restores a kept snapshot; in the container, with the service stopped around it. */
fun restoreCommand(
    installMethod: InstallMethod,
    snapshotPath: String,
): String {
    val restore = "nothomealone restore ${shellQuoted(snapshotPath)}"
    return when (installMethod) {
        InstallMethod.Script -> {
            "sudo $restore"
        }

        InstallMethod.Container -> {
            listOf(
                "docker compose stop $COMPOSE_SERVICE",
                "docker compose run --rm $COMPOSE_SERVICE $restore",
                "docker compose start $COMPOSE_SERVICE",
            ).joinToString(" && ")
        }
    }
}

/** Sets the folder off the server: the [folder] set now, for the admin to change, or `<folder>`, theirs to fill in. */
fun backupTargetCommand(
    installMethod: InstallMethod,
    folder: String? = null,
): String {
    val backupTarget = "nothomealone backup-target ${folder?.let(::shellQuoted) ?: "<folder>"}"
    return when (installMethod) {
        InstallMethod.Script -> "sudo $backupTarget"
        InstallMethod.Container -> "docker compose exec $COMPOSE_SERVICE $backupTarget"
    }
}

private val PLAIN_WORD = Regex("^[A-Za-z0-9_./-]+$")

/** The path as one shell word: as it is when it needs no quoting, else in single quotes. */
private fun shellQuoted(path: String): String = if (PLAIN_WORD.matches(path)) path else "'${path.replace("'", "'\\''")}'"
