package com.nothomealone.appupdate

import com.nothomealone.data.api.testAppInfo
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.request.HttpRequestData
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.time.Instant

class GitHubAppReleasesTest {
    private val requests = mutableListOf<HttpRequestData>()

    /** The releases of [testRepository] on GitHub, whose API answers each page with [page]. */
    private fun gitHub(page: (Int) -> Pair<HttpStatusCode, String>): GitHubAppReleases {
        val engine =
            MockEngine { request ->
                requests += request
                val (status, body) = page(request.url.parameters["page"]!!.toInt())
                respond(body, status, headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()))
            }
        return GitHubAppReleases(gitHubHttpClient(engine, testAppInfo.userAgent), testRepository)
    }

    private fun versionsOf(releases: List<AppRelease>) = releases.map { it.version.toString() }

    @Test
    fun oneEntryPerAppVersionFromTheEarliestReleaseThatHoldsIt() {
        val releases =
            appReleasesOf(
                listOf(
                    // A server-only release carries the app's files over: the app's version stays the earlier one's.
                    gitHubRelease("web-1.4.3_mobile-0.3.0", publishedAt = "2027-03-10T10:00:00Z"),
                    gitHubRelease("web-1.4.2_mobile-0.3.0", publishedAt = "2027-03-01T10:00:00Z"),
                    gitHubRelease("mobile-v0.2.0", publishedAt = "2027-02-01T10:00:00Z"),
                ),
                includeBetas = true,
            )

        assertEquals(listOf("0.3.0", "0.2.0"), versionsOf(releases))
        val newest = releases.first()
        assertEquals(Instant.parse("2027-03-01T10:00:00Z"), newest.publishedAt)
        assertEquals("https://github.com/$testRepository/releases/tag/web-1.4.2_mobile-0.3.0", newest.pageUrl)
        assertEquals(ReleaseFile("nothomealone-0.3.0.apk", downloadUrl("web-1.4.2_mobile-0.3.0", "nothomealone-0.3.0.apk")), newest.apk)
        assertEquals(ReleaseFile("SHA256SUMS", downloadUrl("web-1.4.2_mobile-0.3.0", "SHA256SUMS")), newest.checksums)
        assertEquals(ReleaseFile("SHA256SUMS.sig", downloadUrl("web-1.4.2_mobile-0.3.0", "SHA256SUMS.sig")), newest.checksumsSignature)
    }

    @Test
    fun releasesThatCantBeInstalledAreLeftOut() {
        val releases =
            appReleasesOf(
                listOf(
                    gitHubRelease("web-1.9.0_mobile-0.9.0", draft = true),
                    gitHubRelease("web-1.8.0_mobile-0.8.0", prerelease = true),
                    gitHubRelease("web-1.7.0_mobile-0.7.0", files = listOf(CHECKSUMS_NAME, CHECKSUMS_SIGNATURE_NAME)),
                    gitHubRelease("web-1.6.0_mobile-0.6.0", files = listOf("nothomealone-0.6.0.apk", CHECKSUMS_SIGNATURE_NAME)),
                    gitHubRelease("web-1.5.0_mobile-0.5.0", files = listOf("nothomealone-0.5.0.apk", CHECKSUMS_NAME)),
                    // The APK of another version doesn't count.
                    gitHubRelease(
                        "web-1.4.0_mobile-0.4.0",
                        files = listOf("nothomealone-0.3.0.apk", CHECKSUMS_NAME, CHECKSUMS_SIGNATURE_NAME),
                    ),
                    gitHubRelease("web-1.3.5_mobile-0.3.5", publishedAt = null),
                    gitHubRelease(
                        "web-v1.3.0",
                        files = listOf("nothomealone-1.3.0-linux-x64.tar.gz", CHECKSUMS_NAME, CHECKSUMS_SIGNATURE_NAME),
                    ),
                    gitHubRelease("web-1.2.0_mobile-0.2.0"),
                ),
                includeBetas = true,
            )

        assertEquals(listOf("0.2.0"), versionsOf(releases))
    }

    @Test
    fun aDraftOrPreReleaseDoesntHideTheReleaseThatHoldsTheVersion() {
        val releases =
            appReleasesOf(
                listOf(
                    gitHubRelease("web-1.4.3_mobile-0.3.0", publishedAt = "2027-03-10T10:00:00Z"),
                    gitHubRelease("web-1.4.2_mobile-0.3.0", publishedAt = "2027-03-01T10:00:00Z", prerelease = true),
                ),
                includeBetas = true,
            )

        assertEquals(Instant.parse("2027-03-10T10:00:00Z"), releases.single().publishedAt)
    }

    @Test
    fun betasAreListedOnlyForWhoeverIncludesThem() {
        fun beta(
            tag: String,
            app: String,
            publishedAt: String,
        ) = gitHubRelease(tag, publishedAt, listOf("nothomealone-$app.apk", CHECKSUMS_NAME, CHECKSUMS_SIGNATURE_NAME), prerelease = true)
        val releases =
            listOf(
                gitHubRelease("web-1.30.0_mobile-0.11.0", publishedAt = "2027-04-01T10:00:00Z"),
                beta("v1.30.0-beta.3", app = "0.11.0-beta.2", publishedAt = "2027-03-20T10:00:00Z"),
                beta("v1.30.0-beta.2", app = "0.11.0-beta.1", publishedAt = "2027-03-15T10:00:00Z"),
                beta("v1.30.0-beta.1", app = "0.11.0-beta.1", publishedAt = "2027-03-10T10:00:00Z"),
                // Only carries the stable app over: even published earlier, it doesn't stand in for the stable release.
                beta("v1.29.0-beta.1", app = "0.10.0", publishedAt = "2027-02-01T10:00:00Z"),
                gitHubRelease("web-1.29.0_mobile-0.10.0", publishedAt = "2027-03-01T10:00:00Z"),
            )

        val withBetas = appReleasesOf(releases, includeBetas = true)

        assertEquals(listOf("0.11.0", "0.10.0"), versionsOf(appReleasesOf(releases, includeBetas = false)))
        assertEquals(listOf("0.11.0", "0.11.0-beta.2", "0.11.0-beta.1", "0.10.0"), versionsOf(withBetas))
        assertEquals(downloadUrl("v1.30.0-beta.1", "nothomealone-0.11.0-beta.1.apk"), withBetas[2].apk.url)
        assertEquals("https://github.com/$testRepository/releases/tag/web-1.29.0_mobile-0.10.0", withBetas.last().pageUrl)
    }

    @Test
    fun theNewestVersionComesFirstWhateverTheOrderOfPublishing() {
        val releases =
            appReleasesOf(
                listOf(
                    // A fix to an older line, published after the newer one.
                    gitHubRelease("web-1.3.1_mobile-0.2.1", publishedAt = "2027-04-01T10:00:00Z"),
                    gitHubRelease("web-1.5.0_mobile-0.4.0-beta.1", publishedAt = "2027-03-20T10:00:00Z"),
                    gitHubRelease("web-1.4.0_mobile-0.3.0", publishedAt = "2027-03-01T10:00:00Z"),
                    gitHubRelease("mobile-v0.10.0", publishedAt = "2027-05-01T10:00:00Z"),
                    gitHubRelease("web-1.5.0_mobile-0.4.0", publishedAt = "2027-03-25T10:00:00Z"),
                ),
                includeBetas = true,
            )

        assertEquals(listOf("0.10.0", "0.4.0", "0.4.0-beta.1", "0.3.0", "0.2.1"), versionsOf(releases))
    }

    @Test
    fun theVersionsAreReadPageByPageWithNoToken() =
        runTest {
            val firstPage = (1..100).map { gitHubRelease("web-1.0.${it}_mobile-0.$it.0") }
            val releases =
                gitHub { page ->
                    HttpStatusCode.OK to releasesJson(if (page == 1) firstPage else listOf(gitHubRelease("mobile-v0.0.1")))
                }

            val versions = releases.versions(includeBetas = false)

            assertEquals(101, versions.size)
            assertEquals("0.100.0", versions.first().version.toString())
            assertEquals("0.0.1", versions.last().version.toString())
            assertEquals(listOf("1", "2"), requests.map { it.url.parameters["page"] })
            requests.forEach { request ->
                assertEquals("api.github.com", request.url.host)
                assertEquals("/repos/$testRepository/releases", request.url.encodedPath)
                assertEquals("100", request.url.parameters["per_page"])
                assertEquals("application/vnd.github+json", request.headers[HttpHeaders.Accept])
                assertEquals("2022-11-28", request.headers["X-GitHub-Api-Version"])
                assertEquals(testAppInfo.userAgent, request.headers[HttpHeaders.UserAgent])
                assertEquals(null, request.headers[HttpHeaders.Authorization])
            }
        }

    @Test
    fun aShortPageIsTheLast() =
        runTest {
            val releases = gitHub { HttpStatusCode.OK to releasesJson(listOf(gitHubRelease("mobile-v0.2.0"))) }

            assertEquals(listOf("0.2.0"), versionsOf(releases.versions(includeBetas = false)))
            assertEquals(1, requests.size)
        }

    @Test
    fun aMisbehavingAnswerIsReadForTenPagesAtMost() =
        runTest {
            val fullPage = releasesJson((1..100).map { gitHubRelease("web-v1.0.$it", files = emptyList()) })
            val releases = gitHub { HttpStatusCode.OK to fullPage }

            assertEquals(emptyList(), releases.versions(includeBetas = false))
            assertEquals(10, requests.size)
        }

    @Test
    fun fieldsTheAppDoesntReadAreIgnored() =
        runTest {
            val releases =
                gitHub {
                    HttpStatusCode.OK to
                        """
                        [{"id": 7, "name": "NotHomeAlone 1.4.2", "tag_name": "web-1.4.2_mobile-0.3.0",
                          "html_url": "https://github.com/o/r/releases/tag/web-1.4.2_mobile-0.3.0", "draft": false,
                          "prerelease": false, "published_at": "2027-03-01T10:00:00Z", "body": "Notes",
                          "assets": [
                            {"id": 1, "size": 10, "name": "nothomealone-0.3.0.apk", "browser_download_url": "https://x/apk"},
                            {"id": 2, "size": 10, "name": "SHA256SUMS", "browser_download_url": "https://x/sums"},
                            {"id": 3, "size": 10, "name": "SHA256SUMS.sig", "browser_download_url": "https://x/sig"}
                          ]}]
                        """.trimIndent()
                }

            val release = releases.versions(includeBetas = false).single()

            assertEquals("0.3.0", release.version.toString())
            assertEquals("https://x/apk", release.apk.url)
        }

    @Test
    fun aRefusalSaysGitHubsStatus() =
        runTest {
            val releases = gitHub { HttpStatusCode.Forbidden to """{"message":"API rate limit exceeded"}""" }

            val refused = assertFailsWith<GitHubRefusedException> { releases.versions(includeBetas = false) }

            assertEquals(403, refused.status)
        }

    @Test
    fun aRefusalOnALaterPageRefusesTheWhole() =
        runTest {
            val firstPage = releasesJson((1..100).map { gitHubRelease("web-1.0.${it}_mobile-0.$it.0") })
            val releases =
                gitHub { page -> if (page == 1) HttpStatusCode.OK to firstPage else HttpStatusCode.TooManyRequests to "" }

            assertEquals(429, assertFailsWith<GitHubRefusedException> { releases.versions(includeBetas = false) }.status)
        }
}
