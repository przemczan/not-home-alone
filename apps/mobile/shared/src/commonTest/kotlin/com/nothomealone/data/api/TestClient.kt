package com.nothomealone.data.api

import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.SystemDescription
import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.MockRequestHandler
import io.ktor.client.plugins.defaultRequest
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.headersOf

val testAppInfo =
    AppInfo(
        versionName = "0.1.0",
        applicationId = "com.notnullsoft.nothomealone",
        buildFlavor = "fdroid",
        installerPackage = null,
        system = SystemDescription(release = "Android 17", device = "Google Pixel 9"),
        appSignInRedirectUri = "com.notnullsoft.nothomealone:/app-sign-in",
        appDownloadPage = "https://notnullsoft.pl/nothomealone/",
        releaseRepository = "przemczan/not-home-alone",
    )

/** The app's client on a [MockEngine] answering with [handler], against `https://home.example`. */
fun testApiClient(
    token: String? = "token-1",
    onUnauthorized: suspend () -> Unit = {},
    onProblem: suspend (ApiProblem) -> Unit = {},
    handler: MockRequestHandler,
): HttpClient = testApiClient(tokenProvider = { token }, onUnauthorized = onUnauthorized, onProblem = onProblem, handler = handler)

/** The app's client on a [MockEngine], with the token from [tokenProvider], against `https://home.example`. */
fun testApiClient(
    tokenProvider: TokenProvider,
    onUnauthorized: suspend () -> Unit = {},
    onProblem: suspend (ApiProblem) -> Unit = {},
    handler: MockRequestHandler,
): HttpClient =
    apiHttpClient(
        engine = MockEngine(handler),
        appInfo = testAppInfo,
        tokenProvider = tokenProvider,
        onUnauthorized = onUnauthorized,
        onProblem = onProblem,
    ) {
        defaultRequest { url("https://home.example") }
    }

val problemJsonHeaders = headersOf(HttpHeaders.ContentType, ContentType("application", "problem+json").toString())
