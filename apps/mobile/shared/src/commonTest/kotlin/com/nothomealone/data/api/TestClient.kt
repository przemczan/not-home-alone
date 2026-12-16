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
        buildFlavor = "fdroid",
        installerPackage = null,
        system = SystemDescription(release = "Android 17", device = "Google Pixel 9"),
    )

/** The app's client on a [MockEngine] answering with [handler], against `https://home.example`. */
fun testApiClient(
    token: String? = "token-1",
    onUnauthorized: suspend () -> Unit = {},
    handler: MockRequestHandler,
): HttpClient =
    apiHttpClient(
        engine = MockEngine(handler),
        appInfo = testAppInfo,
        tokenProvider = { token },
        onUnauthorized = onUnauthorized,
    ) {
        defaultRequest { url("https://home.example") }
    }

val problemJsonHeaders = headersOf(HttpHeaders.ContentType, ContentType("application", "problem+json").toString())
