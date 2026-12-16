package com.nothomealone.data.api

import io.ktor.client.plugins.api.Send
import io.ktor.client.plugins.api.createClientPlugin
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode

/** Where the bearer token comes from: the token store, once sign-in supplies it. */
fun interface TokenProvider {
    /** The signed-in member's token, or null when signed out. */
    suspend fun bearerToken(): String?
}

class BearerAuthConfig {
    lateinit var tokenProvider: TokenProvider

    /**
     * Called when the server answers `401` to a request that carried the token: it is no longer valid, so
     * the member signs in again. A 401 to a request sent signed out ends nothing.
     */
    var onUnauthorized: suspend () -> Unit = {}
}

/**
 * Adds `Authorization: Bearer` to every request (docs/architecture/decisions/0007). Ktor's own Auth plugin
 * isn't used, as it doesn't reach the live-updates socket and retries on 401 instead of signing out.
 */
val BearerAuth =
    createClientPlugin("BearerAuth", ::BearerAuthConfig) {
        val tokenProvider = pluginConfig.tokenProvider
        val onUnauthorized = pluginConfig.onUnauthorized
        // On Send, so the 401 is seen before the answer is validated into an ApiProblemException.
        on(Send) { request ->
            val token = tokenProvider.bearerToken()
            if (token != null) request.headers[HttpHeaders.Authorization] = "Bearer $token"
            val call = proceed(request)
            if (token != null && call.response.status == HttpStatusCode.Unauthorized) onUnauthorized()
            call
        }
    }
