package com.nothomealone.version

import com.nothomealone.data.api.appApiVersions
import io.ktor.client.HttpClientConfig
import io.ktor.client.plugins.api.createClientPlugin
import io.ktor.http.Headers
import io.ktor.http.fromHttpToGmtDate
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlin.time.Duration.Companion.days
import kotlin.time.Instant

/**
 * What the server's answers on this app's API version say about its retirement
 * (docs/architecture/decisions/0014): when it was or will be deprecated, and its [sunset], after which the
 * server answers 410 Gone.
 */
data class DeprecationNotice(
    /** Null when the header gave no date, as the older `Deprecation: true` does: deprecated already. */
    val deprecatedAt: Instant?,
    val sunset: Instant?,
)

/** The latest [DeprecationNotice] the API's answers carried; null while none did. */
class ApiDeprecation {
    private val current = MutableStateFlow<DeprecationNotice?>(null)
    val notice: StateFlow<DeprecationNotice?> = current.asStateFlow()

    /**
     * Reads the headers of an answer on the API's [path]. Only this app's API version counts, and an answer
     * without the header changes nothing, since uploads and downloads may not carry it.
     */
    fun onResponse(
        path: String,
        headers: Headers,
    ) {
        if (!path.startsWith("/api/${appApiVersions.last()}/")) return
        parseDeprecationNotice(headers[DEPRECATION], headers[SUNSET])?.let { current.value = it }
    }

    private companion object {
        const val DEPRECATION = "Deprecation"
        const val SUNSET = "Sunset"
    }
}

/** Installs the plugin that hands every answer's headers to [apiDeprecation]. */
fun HttpClientConfig<*>.installApiDeprecation(apiDeprecation: ApiDeprecation) {
    install(
        createClientPlugin("ApiDeprecation") {
            onResponse { response -> apiDeprecation.onResponse(response.call.request.url.encodedPath, response.headers) }
        },
    )
}

/** The notice of a `Deprecation` header, with the `Sunset` beside it; null without a valid `Deprecation`. */
fun parseDeprecationNotice(
    deprecation: String?,
    sunset: String?,
): DeprecationNotice? {
    val value = deprecation?.trim() ?: return null
    val deprecatedAt =
        when {
            value.equals("true", ignoreCase = true) -> null
            else -> parseHeaderDate(value) ?: return null
        }
    return DeprecationNotice(deprecatedAt = deprecatedAt, sunset = sunset?.let(::parseHeaderDate))
}

/**
 * A date as RFC 9745's `Deprecation` gives it, a structured-field date `@<seconds since the epoch>`, or as
 * an HTTP-date, which RFC 8594's `Sunset` and the drafts before RFC 9745 use; null when it is neither.
 */
fun parseHeaderDate(value: String): Instant? {
    val trimmed = value.trim()
    if (trimmed.startsWith("@")) return trimmed.drop(1).toLongOrNull()?.let(Instant::fromEpochSeconds)
    return runCatching { Instant.fromEpochMilliseconds(trimmed.fromHttpToGmtDate().timestamp) }.getOrNull()
}

/** How long before the sunset the notice can't be hidden (docs/mobile-app/decisions/0018). */
val SunsetWarning = 30.days

/** What Today says of a newer app: a row while it can wait, the next step above the dock once it can't. */
sealed interface NewerAppBanner {
    /** "A new version of the app is available.", which the member can hide for this app version. */
    data object Available : NewerAppBanner

    /** "Update by {{date}}", which can't be hidden. */
    data class UpdateBy(
        val sunset: Instant,
    ) : NewerAppBanner
}

/**
 * The notice to show for [notice] at [now]: none until the API version is deprecated, the final form within
 * [SunsetWarning] of its sunset, and otherwise the plain form unless hidden for [appVersion].
 */
fun newerAppBanner(
    notice: DeprecationNotice?,
    now: Instant,
    appVersion: String,
    hiddenForVersion: String?,
): NewerAppBanner? {
    if (notice == null) return null
    if (notice.deprecatedAt != null && notice.deprecatedAt > now) return null
    if (notice.sunset != null && now >= notice.sunset - SunsetWarning) return NewerAppBanner.UpdateBy(notice.sunset)
    return if (hiddenForVersion == appVersion) null else NewerAppBanner.Available
}
