package com.nothomealone.auth

import kotlin.io.encoding.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

class PkceTest {
    private val base64Url = Base64.UrlSafe.withPadding(Base64.PaddingOption.ABSENT)

    @Test
    fun derivesTheChallengeOfRfc7636AppendixB() {
        // The RFC's octet sequence, whose base64url encoding is its example verifier.
        val octets =
            intArrayOf(
                116,
                24,
                223,
                180,
                151,
                153,
                224,
                37,
                79,
                250,
                96,
                125,
                216,
                173,
                187,
                186,
                22,
                212,
                37,
                77,
                105,
                214,
                191,
                240,
                91,
                88,
                5,
                88,
                83,
                132,
                141,
                121,
            )
        val verifier = base64Url.encode(ByteArray(octets.size) { octets[it].toByte() })

        val pair = Pkce.pairFor(verifier)

        assertEquals(verifier, pair.verifier)
        assertEquals("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", pair.challenge)
    }

    @Test
    fun aNewPairsVerifierIs43Base64UrlCharactersAndMatchesItsChallenge() {
        val pair = Pkce.newPair()

        assertEquals(43, pair.verifier.length)
        assertTrue(pair.verifier.all { it.isLetterOrDigit() || it == '-' || it == '_' }, pair.verifier)
        assertEquals(Pkce.pairFor(pair.verifier).challenge, pair.challenge)
        assertEquals(43, pair.challenge.length)
    }

    @Test
    fun randomValuesDifferBetweenCalls() {
        val values = List(20) { Pkce.newRandomValue() }

        assertEquals(20, values.toSet().size)
        assertNotEquals(Pkce.newPair().verifier, Pkce.newPair().verifier)
    }
}
