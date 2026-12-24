package com.nothomealone.auth

import io.ktor.http.URLBuilder
import io.ktor.http.Url
import io.ktor.http.takeFrom
import kotlinx.serialization.Serializable

/**
 * A sign-in the browser is open for: what its return must match and what the code swaps with. It is kept
 * in the screen's saved state, so it survives the process dying while the browser is open.
 */
@Serializable
data class PendingSignIn(
    val serverHost: String,
    val codeVerifier: String,
    val state: String,
)

/** A sign-in to open in the browser. */
data class StartedSignIn(
    val pending: PendingSignIn,
    /** The server's `/app-sign-in` page with the PKCE challenge, the app link and `state`. */
    val browserUrl: String,
)

/** What the browser brought back on the app link. */
sealed interface SignInReturn {
    data class Code(
        val code: String,
    ) : SignInReturn

    /** A wrong `state`, an `error` such as `access_denied`, or no code: sign-in failed, whatever the cause. */
    data object Failed : SignInReturn
}

/**
 * The browser side of the app's sign-in (accounts-and-access 0016): the page the app opens, and the code
 * the server sends back to [redirectUri], the link on the app's own scheme (mobile-app 0023).
 */
class AppSignIn(
    private val redirectUri: String,
) {
    private val redirect = Url(redirectUri)

    fun start(
        server: ServerAddress,
        pkce: PkcePair = Pkce.newPair(),
        state: String = Pkce.newRandomValue(),
    ): StartedSignIn {
        val url =
            URLBuilder()
                .takeFrom("${server.origin}/app-sign-in")
                .apply {
                    parameters.append("redirect_uri", redirectUri)
                    parameters.append("code_challenge", pkce.challenge)
                    parameters.append("code_challenge_method", "S256")
                    parameters.append("state", state)
                }.buildString()
        return StartedSignIn(PendingSignIn(server.host, pkce.verifier, state), url)
    }

    /**
     * Whether [uri] is the app link, as opposed to any other link the app is opened with. The manifest
     * matches the scheme only, as Android ignores paths without a host, so the path is checked here.
     */
    fun isReturn(uri: String): Boolean {
        val url = runCatching { Url(uri) }.getOrNull() ?: return false
        return url.protocol == redirect.protocol && url.host == redirect.host && url.encodedPath == redirect.encodedPath
    }

    fun readReturn(
        uri: String,
        pending: PendingSignIn,
    ): SignInReturn {
        if (!isReturn(uri)) return SignInReturn.Failed
        val parameters = Url(uri).parameters
        val code = parameters["code"]
        return when {
            parameters["state"] != pending.state -> SignInReturn.Failed
            parameters["error"] != null -> SignInReturn.Failed
            code.isNullOrEmpty() -> SignInReturn.Failed
            else -> SignInReturn.Code(code)
        }
    }
}
