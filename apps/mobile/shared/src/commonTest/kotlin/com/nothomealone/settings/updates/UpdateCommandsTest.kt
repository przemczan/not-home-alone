package com.nothomealone.settings.updates

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** The web's apps/web/src/surfaces/settings/update-commands.test.ts. */
class UpdateCommandsTest {
    @Test
    fun areTheOnesTheInstallMethodsRun() {
        assertEquals("sudo nothomealone update-from-ui on", UPDATE_FROM_UI_ON)
        assertEquals("sudo nothomealone update-recover", UPDATE_RECOVER)
        assertEquals("docker compose pull", COMPOSE_PULL)
        assertEquals("docker compose up -d", COMPOSE_UP)
    }

    @Test
    fun buildsTheOneLinerFromTheRepository() {
        assertEquals(
            "curl -fsSL https://github.com/family-apps/nothomealone/releases/latest/download/install.sh | sudo bash",
            oneLiner("family-apps/nothomealone"),
        )
    }

    @Test
    fun numbersTheStepsOfARunFrom1To5() {
        val steps =
            listOf(
                UpdateRunStep.Downloading,
                UpdateRunStep.Checking,
                UpdateRunStep.BackingUp,
                UpdateRunStep.Installing,
                UpdateRunStep.Restarting,
            )
        assertEquals(listOf(1, 2, 3, 4, 5), steps.map(::stepIndex))
        assertEquals(UPDATE_STEP_COUNT, steps.size)
    }

    @Test
    fun putsBuildingWhereDownloadingIs() {
        assertEquals(1, stepIndex(UpdateRunStep.Building))
    }

    @Test
    fun readsAGitHubRepositoryOffTheGitModeUrl() {
        listOf(
            "https://github.com/anna/nothomealone",
            "https://github.com/anna/nothomealone.git",
            "git@github.com:anna/nothomealone.git",
            "ssh://git@github.com/anna/nothomealone.git",
        ).forEach { assertEquals("anna/nothomealone", githubRepository(it), it) }
        assertNull(githubRepository("https://gitlab.com/anna/nothomealone.git"))
    }

    @Test
    fun givesRollingBackNoNumber() {
        assertNull(stepIndex(UpdateRunStep.RollingBack))
    }
}
