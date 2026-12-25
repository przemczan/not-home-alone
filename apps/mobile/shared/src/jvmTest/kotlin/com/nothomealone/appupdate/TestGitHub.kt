package com.nothomealone.appupdate

import com.nothomealone.data.api.testAppInfo
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.awaitCancellation
import java.io.File
import java.io.IOException
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.Signature
import java.util.Base64
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.fail

/** An ed25519 key of the tests' own, which signs a release's `SHA256SUMS` as the release workflow does. */
internal class TestSigner {
    private val pair = KeyPairGenerator.getInstance("Ed25519").generateKeyPair()

    // The raw key is the last 32 bytes of its SubjectPublicKeyInfo (RFC 8410).
    private val raw =
        pair.public.encoded
            .takeLast(32)
            .toByteArray()

    val key = ReleaseSigningKey(keyIdOf(raw), Base64.getEncoder().encodeToString(raw))

    /** `SHA256SUMS.sig`'s line for [message]. */
    fun signatureLine(message: ByteArray): String {
        val signature =
            Signature.getInstance("Ed25519").run {
                initSign(pair.private)
                update(message)
                sign()
            }
        return "ed25519 ${key.id} ${Base64.getEncoder().encodeToString(signature)}\n"
    }
}

/** A key's id, as deploy/keys/release-signing/ names it: the first 16 hex digits of the SHA-256 of its raw bytes. */
internal fun keyIdOf(raw: ByteArray): String = sha256Hex(raw).take(16)

internal fun sha256Hex(bytes: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(bytes).toHexString()

/** The repository's root, which the tests read the update helper's signed fixture from. */
internal val repositoryRoot: File =
    generateSequence(File("").absoluteFile) { it.parentFile }.firstOrNull { File(it, "pnpm-workspace.yaml").exists() }
        ?: fail("The repository's root, with pnpm-workspace.yaml, isn't above ${File("").absolutePath}")

/**
 * packages/update-helper's signed release: a `SHA256SUMS` listing one file, signed by the fixture's key and
 * by a key nobody pins, as the update helper's own tests read it.
 */
internal object SignedFixture {
    private val directory = File(repositoryRoot, "packages/update-helper/src/release/fixtures/signed-release")

    const val FILE_NAME = "nothomealone-1.2.3-linux-x64.tar.gz"
    const val KEY_ID = "03803a25a2b3bf1d"

    /** The id of the other key that signs it, which no list pins. */
    const val UNPINNED_KEY_ID = "df53724ffb28d242"

    val checksums: ByteArray get() = File(directory, CHECKSUMS_NAME).readBytes()
    val signatures: String get() = File(directory, CHECKSUMS_SIGNATURE_NAME).readText()
    val file: ByteArray get() = File(directory, FILE_NAME).readBytes()

    /** The fixture key's raw 32 bytes, from its PEM's SubjectPublicKeyInfo. */
    val rawKey: ByteArray
        get() {
            val pem = File(directory, "release-signing-keys/$KEY_ID.pem").readText()
            val der = Base64.getDecoder().decode(pem.lines().filterNot { it.startsWith("-----") }.joinToString(""))
            return der.takeLast(32).toByteArray()
        }

    val key: ReleaseSigningKey get() = ReleaseSigningKey(KEY_ID, Base64.getEncoder().encodeToString(rawKey))

    /** The fixture as a release whose "APK" is its one file, served by [gitHub] under [tag]. */
    fun servedBy(
        gitHub: TestGitHub,
        tag: String = "web-1.2.3_mobile-1.2.3",
    ): AppRelease {
        val release = appRelease("1.2.3").let { it.copy(apk = ReleaseFile(FILE_NAME, downloadUrl(tag, FILE_NAME))) }
        gitHub.files[downloadUrl(tag, FILE_NAME)] = file
        gitHub.files[release.checksums.url] = checksums
        gitHub.files[release.checksumsSignature.url] = signatures.encodeToByteArray()
        return release
    }
}

/**
 * GitHub on a [MockEngine]: the API lists [releases], and each download URL serves its bytes in [files].
 * A URL in neither answers 404; [failing] URLs fail as an unreachable host does, and [stuck] ones never answer.
 */
internal class TestGitHub {
    val releases = CopyOnWriteArrayList<GitHubRelease>()
    val files = ConcurrentHashMap<String, ByteArray>()
    val failing: MutableSet<String> = ConcurrentHashMap.newKeySet()

    val stuck: MutableSet<String> = ConcurrentHashMap.newKeySet()

    /** The API's status instead of the list, such as 403 for its rate limit; null lists the releases. */
    @Volatile
    var apiStatus: HttpStatusCode? = null

    /** The API can't be reached, as offline. */
    @Volatile
    var apiUnreachable = false

    /** The API never answers: [apiAsked] completes once it is asked, and [apiGivenUp] once its caller gives up. */
    @Volatile
    var apiStuck = false

    val apiAsked = CompletableDeferred<Unit>()
    val apiGivenUp = CompletableDeferred<Unit>()

    /** Every URL asked, in order. */
    val requested = CopyOnWriteArrayList<String>()

    val engine =
        MockEngine { request ->
            val url = request.url.toString().substringBefore('?')
            requested += url
            when {
                request.url.host == "api.github.com" -> {
                    if (apiUnreachable) throw IOException("api.github.com can't be reached")
                    if (apiStuck) {
                        apiAsked.complete(Unit)
                        try {
                            awaitCancellation()
                        } finally {
                            apiGivenUp.complete(Unit)
                        }
                    }
                    val status = apiStatus
                    if (status != null) {
                        respond("""{"message":"API rate limit exceeded"}""", status, jsonHeaders)
                    } else {
                        respond(releasesJson(releases.toList()), HttpStatusCode.OK, jsonHeaders)
                    }
                }

                url in failing -> {
                    throw IOException("$url can't be reached")
                }

                url in stuck -> {
                    awaitCancellation()
                }

                else -> {
                    val bytes = files[url]
                    if (bytes == null) {
                        respond("Not Found", HttpStatusCode.NotFound)
                    } else {
                        respond(bytes, HttpStatusCode.OK, headersOf(HttpHeaders.ContentLength, bytes.size.toString()))
                    }
                }
            }
        }

    val client = gitHubHttpClient(engine, testAppInfo.userAgent)

    /**
     * Publishes the app version [version] with [apk], its `SHA256SUMS` signed by [signer], in a release
     * published at [publishedAt], a pre-release when it is a beta; answers the release as the app reads it.
     */
    fun publish(
        version: String,
        apk: ByteArray,
        signer: TestSigner,
        publishedAt: String = "2027-03-01T10:00:00Z",
    ): AppRelease {
        val appVersion = checkNotNull(AppVersion.parse(version))
        val name = apkName(appVersion)
        val tag = if (appVersion.isBeta) "v1.0.0-${appVersion.preRelease}" else "web-1.0.0_mobile-$version"
        val files = listOf(name, CHECKSUMS_NAME, CHECKSUMS_SIGNATURE_NAME)
        val release = gitHubRelease(tag, publishedAt, files, prerelease = appVersion.isBeta)
        releases += release
        val checksums = "${sha256Hex(apk)}  $name\n".encodeToByteArray()
        this.files[downloadUrl(tag, name)] = apk
        this.files[downloadUrl(tag, CHECKSUMS_NAME)] = checksums
        this.files[downloadUrl(tag, CHECKSUMS_SIGNATURE_NAME)] = signer.signatureLine(checksums).encodeToByteArray()
        return appReleasesOf(listOf(release), includeBetas = true).single()
    }

    private companion object {
        val jsonHeaders = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())
    }
}
