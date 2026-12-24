package com.nothomealone.appupdate

import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.plugins.UserAgent
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.parameter
import io.ktor.http.HttpHeaders
import io.ktor.http.isSuccess
import io.ktor.serialization.kotlinx.json.json
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.time.Instant

/** One app version on GitHub, from the earliest release that holds its APK (docs/mobile-app/decisions/0026). */
data class AppRelease(
    val version: AppVersion,
    val publishedAt: Instant,
    /** The release's page on GitHub, with its notes. */
    val pageUrl: String,
    val apk: ReleaseFile,
    val checksums: ReleaseFile,
    val checksumsSignature: ReleaseFile,
)

/** A file of a release, by its name and where it downloads from. */
data class ReleaseFile(
    val name: String,
    val url: String,
)

/** GitHub answered with something other than the releases, such as its rate limit for calls with no token. */
class GitHubRefusedException(
    val status: Int,
) : Exception("GitHub answered $status")

/**
 * The app versions released on GitHub, read from [repository]'s releases (`owner/repo`) with no token, as
 * the release workflow publishes them (docs/mobile-app/releasing.md).
 */
class GitHubAppReleases(
    private val client: HttpClient,
    private val repository: String,
) {
    /** Every app version released, newest first, with the betas only when [includeBetas]. */
    suspend fun versions(includeBetas: Boolean): List<AppRelease> = appReleasesOf(allReleases(), includeBetas)

    private suspend fun allReleases(): List<GitHubRelease> {
        val releases = mutableListOf<GitHubRelease>()
        for (page in 1..MAX_PAGES) {
            val response =
                client.get("$API_ORIGIN/repos/$repository/releases") {
                    header(HttpHeaders.Accept, "application/vnd.github+json")
                    header("X-GitHub-Api-Version", API_VERSION)
                    parameter("per_page", PAGE_SIZE)
                    parameter("page", page)
                }
            if (!response.status.isSuccess()) throw GitHubRefusedException(response.status.value)
            val pageReleases = response.body<List<GitHubRelease>>()
            releases += pageReleases
            if (pageReleases.size < PAGE_SIZE) break
        }
        return releases
    }

    private companion object {
        const val API_ORIGIN = "https://api.github.com"
        const val API_VERSION = "2022-11-28"
        const val PAGE_SIZE = 100

        // Ten pages are a thousand releases: more than the app will ever have, and a bound on a misbehaving answer.
        const val MAX_PAGES = 10
    }
}

/**
 * The client the updater reads GitHub with: its own, as the API's client sends the session's token and
 * reports to the version gate. GitHub asks every call for a User-Agent; [userAgent] is the app's.
 */
fun gitHubHttpClient(
    engine: HttpClientEngine,
    userAgent: String,
): HttpClient =
    HttpClient(engine) {
        install(ContentNegotiation) { json(Json { ignoreUnknownKeys = true }) }
        install(UserAgent) { agent = userAgent }
    }

/**
 * The app versions [releases] hold, newest first, one per version: the earliest published release that
 * holds its APK, since later ones only carry the app's files over. Drafts and releases with no APK,
 * `SHA256SUMS` or signature are left out, and so are pre-releases, unless [includeBetas] and they hold a beta.
 */
internal fun appReleasesOf(
    releases: List<GitHubRelease>,
    includeBetas: Boolean,
): List<AppRelease> =
    releases
        .filter { !it.draft && (includeBetas || !it.prerelease) }
        .mapNotNull(::appReleaseOf)
        .groupBy { it.version }
        .map { (_, sameVersion) -> sameVersion.minBy { it.publishedAt } }
        .sortedByDescending { it.version }

private fun appReleaseOf(release: GitHubRelease): AppRelease? {
    val version = (if (release.prerelease) betaVersionOf(release) else appVersionOfTag(release.tagName)) ?: return null
    val publishedAt = release.publishedAt?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: return null
    val files = release.assets.associate { it.name to ReleaseFile(it.name, it.browserDownloadUrl) }
    return AppRelease(
        version = version,
        publishedAt = publishedAt,
        pageUrl = release.htmlUrl,
        apk = files[apkName(version)] ?: return null,
        checksums = files[CHECKSUMS_NAME] ?: return null,
        checksumsSignature = files[CHECKSUMS_SIGNATURE_NAME] ?: return null,
    )
}

// Combined releases are tagged web-<w>_mobile-<m>; those before them mobile-v<m>
// (docs/installation/decisions/0025-one-release-for-both-apps.md).
private val combinedTag = Regex("""web-[^_]+_mobile-(.+)""")
private val mobileTag = Regex("""mobile-v(.+)""")

/** The app version a release's tag names; null for a tag that names none, such as a server-only release. */
internal fun appVersionOfTag(tag: String): AppVersion? {
    val version = (combinedTag.matchEntire(tag) ?: mobileTag.matchEntire(tag))?.groupValues?.get(1) ?: return null
    return AppVersion.parse(version)
}

private val apkFile = Regex("""nothomealone-(.+)\.apk""")

/**
 * The beta of the app a pre-release holds, by its APK's name, as its tag (`v1.30.0-beta.1`) names only the
 * server's version; null for one that carries the last stable app over.
 */
private fun betaVersionOf(release: GitHubRelease): AppVersion? =
    release.assets
        .mapNotNull { apkFile.matchEntire(it.name) }
        .mapNotNull { AppVersion.parse(it.groupValues[1]) }
        .firstOrNull { it.isBeta }

/** The GitHub APK's name in a release, as the release workflow writes it. */
internal fun apkName(version: AppVersion): String = "nothomealone-$version.apk"

internal const val CHECKSUMS_NAME = "SHA256SUMS"
internal const val CHECKSUMS_SIGNATURE_NAME = "SHA256SUMS.sig"

/** A release as GitHub's REST API lists it: only what the app reads. */
@Serializable
internal data class GitHubRelease(
    @SerialName("tag_name") val tagName: String,
    @SerialName("html_url") val htmlUrl: String,
    val draft: Boolean = false,
    val prerelease: Boolean = false,
    @SerialName("published_at") val publishedAt: String? = null,
    val assets: List<GitHubAsset> = emptyList(),
)

@Serializable
internal data class GitHubAsset(
    val name: String,
    @SerialName("browser_download_url") val browserDownloadUrl: String,
)
