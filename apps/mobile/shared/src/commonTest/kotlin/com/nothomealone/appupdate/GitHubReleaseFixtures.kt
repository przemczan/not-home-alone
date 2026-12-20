package com.nothomealone.appupdate

import com.nothomealone.data.api.testAppInfo
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import kotlin.time.Instant

/** The repository testAppInfo reads its releases from. */
internal val testRepository: String = testAppInfo.releaseRepository

/** Where GitHub serves a file of the release tagged [tag]. */
internal fun downloadUrl(
    tag: String,
    name: String,
): String = "https://github.com/$testRepository/releases/download/$tag/$name"

/** The files a release of the app holds: its APK, `SHA256SUMS` and its signature. */
internal fun appFiles(tag: String): List<String> =
    listOf(apkName(checkNotNull(appVersionOfTag(tag)) { "$tag names no app version" }), CHECKSUMS_NAME, CHECKSUMS_SIGNATURE_NAME)

/** A release as GitHub's API lists it, tagged [tag], holding [files]. */
internal fun gitHubRelease(
    tag: String,
    publishedAt: String? = "2027-03-01T10:00:00Z",
    files: List<String> = appFiles(tag),
    draft: Boolean = false,
    prerelease: Boolean = false,
): GitHubRelease =
    GitHubRelease(
        tagName = tag,
        htmlUrl = "https://github.com/$testRepository/releases/tag/$tag",
        draft = draft,
        prerelease = prerelease,
        publishedAt = publishedAt,
        assets = files.map { GitHubAsset(name = it, browserDownloadUrl = downloadUrl(tag, it)) },
    )

/** [releases] as GitHub's API answers them. */
internal fun releasesJson(releases: List<GitHubRelease>): String = Json.encodeToString(ListSerializer(GitHubRelease.serializer()), releases)

/** The app version [version], released at [publishedAt] in a release tagged `web-1.0.0_mobile-<version>`. */
internal fun appRelease(
    version: String,
    publishedAt: Instant = Instant.parse("2027-03-01T10:00:00Z"),
): AppRelease {
    val tag = "web-1.0.0_mobile-$version"
    val appVersion = checkNotNull(AppVersion.parse(version))
    return AppRelease(
        version = appVersion,
        publishedAt = publishedAt,
        pageUrl = "https://github.com/$testRepository/releases/tag/$tag",
        apk = ReleaseFile(apkName(appVersion), downloadUrl(tag, apkName(appVersion))),
        checksums = ReleaseFile(CHECKSUMS_NAME, downloadUrl(tag, CHECKSUMS_NAME)),
        checksumsSignature = ReleaseFile(CHECKSUMS_SIGNATURE_NAME, downloadUrl(tag, CHECKSUMS_SIGNATURE_NAME)),
    )
}
