package com.nothomealone.auth

import io.ktor.http.Url
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class AppSignInTest {
    private val redirect = "com.notnullsoft.nothomealone:/app-sign-in"
    private val appSignIn = AppSignIn(redirect)
    private val pair = Pkce.pairFor("verifier-1234567890123456789012345678901234")
    private val pending = PendingSignIn(testServer.host, pair.verifier, "state-1")

    @Test
    fun startBuildsTheServersSignInPageWithTheChallenge() {
        val started = appSignIn.start(testServer, pair, "state-1")

        val url = Url(started.browserUrl)
        assertEquals("https", url.protocol.name)
        assertEquals("home.nowak.family", url.host)
        assertEquals("/app-sign-in", url.encodedPath)
        assertEquals(redirect, url.parameters["redirect_uri"])
        assertEquals(pair.challenge, url.parameters["code_challenge"])
        assertEquals("S256", url.parameters["code_challenge_method"])
        assertEquals("state-1", url.parameters["state"])
        assertEquals(PendingSignIn(testServer.host, pair.verifier, "state-1"), started.pending)
    }

    @Test
    fun startNeverPutsTheVerifierInTheUrl() {
        val started = appSignIn.start(testServer, pair, "state-1")

        assertFalse(pair.verifier in started.browserUrl)
    }

    @Test
    fun startMakesANewPairAndStateEachTime() {
        val first = appSignIn.start(testServer)
        val second = appSignIn.start(testServer)

        assertTrue(first.pending.state != second.pending.state)
        assertTrue(first.pending.codeVerifier != second.pending.codeVerifier)
    }

    @Test
    fun startKeepsAPortInTheOrigin() {
        val server = checkNotNull(ServerAddress.fromSaved("home.nowak.family:8443"))

        val url = Url(appSignIn.start(server, pair, "s").browserUrl)

        assertEquals(8443, url.port)
    }

    @Test
    fun isReturnOnlyForTheAppLink() {
        assertTrue(appSignIn.isReturn("$redirect?code=abc&state=state-1"))
        assertFalse(appSignIn.isReturn("com.notnullsoft.nothomealone:/other?code=abc"))
        assertFalse(appSignIn.isReturn("com.example.other:/app-sign-in?code=abc"))
        assertFalse(appSignIn.isReturn("https://evil.example/app-sign-in?code=abc"))
        assertFalse(appSignIn.isReturn("nothing at all"))
    }

    @Test
    fun readsTheCodeOfAMatchingReturn() {
        assertEquals(SignInReturn.Code("abc"), appSignIn.readReturn("$redirect?code=abc&state=state-1", pending))
    }

    @Test
    fun aWrongStateFails() {
        assertEquals(SignInReturn.Failed, appSignIn.readReturn("$redirect?code=abc&state=other", pending))
        assertEquals(SignInReturn.Failed, appSignIn.readReturn("$redirect?code=abc", pending))
    }

    @Test
    fun anErrorFails() {
        assertEquals(SignInReturn.Failed, appSignIn.readReturn("$redirect?error=access_denied&state=state-1", pending))
        assertEquals(SignInReturn.Failed, appSignIn.readReturn("$redirect?code=abc&error=access_denied&state=state-1", pending))
    }

    @Test
    fun aMissingOrEmptyCodeFails() {
        assertEquals(SignInReturn.Failed, appSignIn.readReturn("$redirect?state=state-1", pending))
        assertEquals(SignInReturn.Failed, appSignIn.readReturn("$redirect?code=&state=state-1", pending))
    }

    @Test
    fun aLinkThatIsNotTheReturnFails() {
        assertEquals(SignInReturn.Failed, appSignIn.readReturn("com.notnullsoft.nothomealone:/other?code=abc&state=state-1", pending))
    }
}
