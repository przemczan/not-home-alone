package com.nothomealone.appupdate

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class UpdateVersionTest {
    private val installed = AppVersion(0, 2, 0)

    private fun listed(
        vararg versions: String,
        installed: AppVersion? = this.installed,
    ) = versions.map { appRelease(it).toUpdateVersion(installed) }

    @Test
    fun onlyVersionsNewerThanThisAppCanBeChosen() {
        val (newer, preRelease, same, older) = listed("0.3.0", "0.3.0-beta.1", "0.2.0", "0.1.0")

        assertEquals(true to false, newer.choosable to newer.installed)
        assertEquals(true to false, preRelease.choosable to preRelease.installed)
        assertEquals(false to true, same.choosable to same.installed)
        assertEquals(false to false, older.choosable to older.installed)
    }

    @Test
    fun theReleaseOfAPreReleaseBuildCanBeChosen() {
        val (release, preRelease) = listed("0.3.0", "0.3.0-beta.1", installed = AppVersion(0, 3, 0, "beta.1"))

        assertEquals(true, release.choosable)
        assertEquals(true, preRelease.installed)
        assertEquals(false, preRelease.choosable)
    }

    @Test
    fun everyVersionCanBeChosenWhenThisAppsVersionCantBeRead() {
        val versions = listed("0.3.0", "0.2.0", installed = null)

        assertEquals(listOf(true, true), versions.map { it.choosable })
        assertEquals(listOf(false, false), versions.map { it.installed })
    }

    @Test
    fun theNewestVersionIsChosenWhenItIsNewerThanThisApp() {
        assertEquals(AppVersion(0, 4, 0), defaultChoice(listed("0.4.0", "0.3.0", "0.2.0")))
    }

    @Test
    fun noneIsChosenWhenThisAppIsTheNewest() {
        assertNull(defaultChoice(listed("0.2.0", "0.1.0")))
        assertNull(defaultChoice(emptyList()))
    }
}
