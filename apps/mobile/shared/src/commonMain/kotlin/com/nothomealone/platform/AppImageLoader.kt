package com.nothomealone.platform

import coil3.ImageLoader
import coil3.PlatformContext
import coil3.network.ktor3.KtorNetworkFetcherFactory
import coil3.svg.SvgDecoder
import io.ktor.client.HttpClient

/**
 * Coil on the app's own HTTP client (docs/mobile-app/decisions/0006): members' photos and chat's images
 * load with the bearer token, as the server shows them to the family's members only. [CoilCacheCleaner]
 * empties its caches on sign-out. SVG decodes too, for the authenticator app's QR code, a data URL (design 13.2).
 */
fun appImageLoader(
    context: PlatformContext,
    httpClient: () -> HttpClient,
): ImageLoader =
    ImageLoader
        .Builder(context)
        .components {
            add(KtorNetworkFetcherFactory(httpClient = httpClient))
            add(SvgDecoder.Factory())
        }.build()
