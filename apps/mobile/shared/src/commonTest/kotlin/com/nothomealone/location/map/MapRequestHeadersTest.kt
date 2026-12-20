package com.nothomealone.location.map

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class MapRequestHeadersTest {
    private val origin = "https://family.example"

    @Test
    fun theSignedInServersTilesGoWithTheSession() {
        assertEquals(
            mapOf("Authorization" to "Bearer token"),
            mapRequestHeaders("$origin/api/v1/location/tiles/3/4/5", origin, "token"),
        )
    }

    @Test
    fun anOriginWithATrailingSlashMatchesTheSame() {
        assertEquals(
            mapOf("Authorization" to "Bearer token"),
            mapRequestHeaders("$origin/map-assets/fonts/Noto%20Sans%20Regular/0-255.pbf", "$origin/", "token"),
        )
    }

    @Test
    fun aHostedProviderGetsNoSession() {
        assertTrue(mapRequestHeaders("https://tiles.openfreemap.org/styles/liberty", origin, "token").isEmpty())
    }

    @Test
    fun aHostThatOnlyStartsLikeTheServersGetsNoSession() {
        assertTrue(mapRequestHeaders("https://family.example.evil/tiles/1/2/3", origin, "token").isEmpty())
        assertTrue(mapRequestHeaders("https://family.example:8443/tiles/1/2/3", origin, "token").isEmpty())
    }

    @Test
    fun noSessionSendsNoHeader() {
        assertTrue(mapRequestHeaders("$origin/api/v1/location/tiles/3/4/5", origin, null).isEmpty())
    }
}
