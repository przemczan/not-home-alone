package com.nothomealone.data.api

import com.nothomealone.api.infrastructure.ApiClient
import com.nothomealone.platform.AppInfo
import io.ktor.client.HttpClient
import io.ktor.client.HttpClientConfig
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.plugins.UserAgent
import io.ktor.client.plugins.api.createClientPlugin
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.plugins.websocket.WebSockets
import io.ktor.client.utils.EmptyContent
import io.ktor.http.HttpHeaders
import io.ktor.serialization.kotlinx.json.json
import kotlin.time.Duration.Companion.seconds

/**
 * The app's one HTTP client, shared by the generated API, uploads, downloads and the live-updates socket:
 * every request names the app and the phone, carries the bearer token, and turns a failure into an
 * [ApiProblemException] that [onProblem] sees first.
 */
fun apiHttpClient(
    engine: HttpClientEngine,
    appInfo: AppInfo,
    tokenProvider: TokenProvider,
    onUnauthorized: suspend () -> Unit,
    onProblem: suspend (ApiProblem) -> Unit = {},
    configure: HttpClientConfig<*>.() -> Unit = {},
): HttpClient =
    HttpClient(engine) {
        install(UserAgent) { agent = appInfo.userAgent }
        install(ContentNegotiation) {
            json(ApiClient.JSON_DEFAULT)
            json(ApiClient.JSON_DEFAULT, contentType = ProblemJson)
        }
        install(BearerAuth) {
            this.tokenProvider = tokenProvider
            this.onUnauthorized = onUnauthorized
        }
        installApiProblems(onProblem)
        install(NoMediaTypeWithoutBody)
        // Pings keep the live-updates socket open through idle mobile networks and find a dead one.
        install(WebSockets) { pingIntervalMillis = 20.seconds.inWholeMilliseconds }
        configure()
    }

/**
 * Leaves `Content-Type` out of a request with no body. The generated API labels every PUT, POST, PATCH and
 * DELETE as JSON, body or not, and the server refuses JSON with no bytes as a bad request: a tick, an untick
 * or deleting a list was refused so.
 */
internal val NoMediaTypeWithoutBody =
    createClientPlugin("NoMediaTypeWithoutBody") {
        onRequest { request, content ->
            if (content is EmptyContent) request.headers.remove(HttpHeaders.ContentType)
        }
    }
