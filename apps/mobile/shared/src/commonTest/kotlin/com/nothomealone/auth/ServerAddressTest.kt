package com.nothomealone.auth

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class ServerAddressTest {
    private fun hostOf(typed: String): String? = (ServerAddress.parse(typed) as? ServerAddressInput.Valid)?.address?.host

    @Test
    fun readsAPlainHost() {
        assertEquals("home.nowak.family", hostOf("home.nowak.family"))
    }

    @Test
    fun givesTheOriginOverHttps() {
        val address = (ServerAddress.parse("home.nowak.family") as ServerAddressInput.Valid).address

        assertEquals("https://home.nowak.family", address.origin)
    }

    @Test
    fun dropsTheSchemeAndThePath() {
        assertEquals("home.nowak.family", hostOf("https://home.nowak.family/some/path?x=1#top"))
        assertEquals("home.nowak.family", hostOf("HTTPS://home.nowak.family"))
    }

    @Test
    fun dropsSpacesAndATrailingSlash() {
        assertEquals("home.nowak.family", hostOf("  home. nowak.family/ "))
        assertEquals("home.nowak.family", hostOf("home.nowak.family/"))
    }

    @Test
    fun lowercasesTheHost() {
        assertEquals("home.nowak.family", hostOf("Home.NOWAK.Family"))
    }

    @Test
    fun keepsAPortButNotTheDefaultOne() {
        assertEquals("home.nowak.family:8443", hostOf("home.nowak.family:8443"))
        assertEquals("home.nowak.family", hostOf("https://home.nowak.family:443/"))
    }

    @Test
    fun dropsUserInfoAndATrailingDot() {
        assertEquals("home.nowak.family", hostOf("https://user:pass@home.nowak.family./"))
    }

    @Test
    fun acceptsAnIpAddressAndAnIpv6Literal() {
        assertEquals("192.168.1.10:8080", hostOf("192.168.1.10:8080"))
        assertEquals("[::1]:8443", hostOf("[::1]:8443"))
    }

    @Test
    fun asksForHttpsOnAnHttpAddress() {
        assertEquals(ServerAddressInput.NeedsHttps, ServerAddress.parse("http://home.nowak.family"))
        assertEquals(ServerAddressInput.NeedsHttps, ServerAddress.parse(" HTTP://home.nowak.family"))
    }

    @Test
    fun anEmptyAddressIsEmpty() {
        assertEquals(ServerAddressInput.Empty, ServerAddress.parse(""))
        assertEquals(ServerAddressInput.Empty, ServerAddress.parse("   "))
        assertEquals(ServerAddressInput.Empty, ServerAddress.parse("https://"))
    }

    @Test
    fun aNonHostIsInvalid() {
        assertEquals(ServerAddressInput.Invalid, ServerAddress.parse("not a host!"))
        assertEquals(ServerAddressInput.Invalid, ServerAddress.parse("-bad.example"))
        assertEquals(ServerAddressInput.Invalid, ServerAddress.parse("home..family"))
        assertEquals(ServerAddressInput.Invalid, ServerAddress.parse("home.family:123456"))
    }

    @Test
    fun readsASavedHostOrNothingWhenItIsBroken() {
        assertEquals("home.nowak.family", ServerAddress.fromSaved("home.nowak.family")?.host)
        assertNull(ServerAddress.fromSaved(""))
        assertNull(ServerAddress.fromSaved("http://home.nowak.family"))
    }
}
