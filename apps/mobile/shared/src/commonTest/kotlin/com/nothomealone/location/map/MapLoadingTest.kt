package com.nothomealone.location.map

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** When a map that is loading counts as failed. */
class MapLoadingTest {
    @Test
    fun failsOnceItsTilesFailedAndNoneWasDrawn() {
        val loading = MapLoading()
        assertFalse(loading.failedAtIdle(shows = false))
        loading.onTileFailed()
        assertTrue(loading.failedAtIdle(shows = false))
    }

    @Test
    fun aTileMissingOnceOthersDrewLeavesTheMap() {
        val loading = MapLoading()
        loading.failedAtIdle(shows = true)
        loading.onTileFailed()
        assertFalse(loading.failedAtIdle(shows = false))
        assertFalse(loading.failedAtTimeLimit(shows = false))
    }

    @Test
    fun failsWhenNothingCameInTimeButNotWhereItHasNoTiles() {
        assertTrue(MapLoading().failedAtTimeLimit(shows = false))
        assertFalse(MapLoading().failedAtTimeLimit(shows = true))
        val beyondTheMapFile = MapLoading().apply { failedAtIdle(shows = false) }
        assertFalse(beyondTheMapFile.failedAtTimeLimit(shows = false))
    }
}
