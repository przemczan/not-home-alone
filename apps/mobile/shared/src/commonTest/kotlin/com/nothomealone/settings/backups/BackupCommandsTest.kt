package com.nothomealone.settings.backups

import com.nothomealone.settings.InstallMethod
import kotlin.test.Test
import kotlin.test.assertEquals

/** The web's apps/web/src/surfaces/settings/backup-commands.test.ts. */
class BackupCommandsTest {
    private val snapshot = "/var/lib/nothomealone/backups/manual-20261212T143500123Z"

    @Test
    fun runsTheRestoreWithSudoForAScriptInstall() {
        assertEquals("sudo nothomealone restore $snapshot", restoreCommand(InstallMethod.Script, snapshot))
    }

    @Test
    fun stopsTheServiceAroundAOneOffContainerInAContainerInstall() {
        assertEquals(
            "docker compose stop nothomealone && " +
                "docker compose run --rm nothomealone nothomealone restore $snapshot && " +
                "docker compose start nothomealone",
            restoreCommand(InstallMethod.Container, snapshot),
        )
    }

    @Test
    fun quotesAPathTheShellWouldSplit() {
        assertEquals(
            """sudo nothomealone restore '/srv/family'\''s data/backups/daily-1'""",
            restoreCommand(InstallMethod.Script, "/srv/family's data/backups/daily-1"),
        )
    }

    @Test
    fun runsBackupTargetWithSudoForAScriptInstall() {
        assertEquals("sudo nothomealone backup-target <folder>", backupTargetCommand(InstallMethod.Script))
    }

    @Test
    fun runsBackupTargetInTheRunningContainer() {
        assertEquals(
            "docker compose exec nothomealone nothomealone backup-target <folder>",
            backupTargetCommand(InstallMethod.Container),
        )
    }
}
