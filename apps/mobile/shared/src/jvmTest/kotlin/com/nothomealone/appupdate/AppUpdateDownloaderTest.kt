package com.nothomealone.appupdate

import kotlinx.coroutines.test.runTest
import kotlinx.io.files.Path
import java.io.File
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

class AppUpdateDownloaderTest {
    private val directory = Files.createTempDirectory("app-update-downloader-test").toFile()
    private val cacheDirectory = File(directory, "app-updates")
    private val cache = AppUpdateCache(Path(cacheDirectory.path))
    private val gitHub = TestGitHub()
    private val signer = TestSigner()
    private val apk = ByteArray(200_000) { (it * 31).toByte() }

    private fun downloader(keys: List<ReleaseSigningKey> = listOf(signer.key)) = AppUpdateDownloader(gitHub.client, keys, cache)

    private fun cached(): List<String> = cacheDirectory.list()?.sorted().orEmpty()

    @AfterTest
    fun deleteFiles() {
        directory.deleteRecursively()
    }

    private suspend fun assertRefused(
        failure: ReleaseVerificationFailure,
        release: AppRelease,
        keys: List<ReleaseSigningKey> = listOf(signer.key),
    ) {
        val refused = assertFailsWith<ReleaseVerificationException> { downloader(keys).download(release) }
        assertEquals(failure, refused.failure)
        assertEquals(emptyList(), cached(), "No APK is left behind")
    }

    @Test
    fun theReleasesSignedFileIsSavedInTheCache() =
        runTest {
            val release = SignedFixture.servedBy(gitHub)

            val saved = downloader(listOf(SignedFixture.key)).download(release)

            assertEquals(File(cacheDirectory, SignedFixture.FILE_NAME).path, saved.toString())
            assertContentEquals(SignedFixture.file, File(saved.toString()).readBytes())
        }

    @Test
    fun anApkIsDownloadedVerifiedAndReportsItsProgress() =
        runTest {
            val release = gitHub.publish("0.3.0", apk, signer)
            val progress = mutableListOf<DownloadProgress>()

            val saved = downloader().download(release) { progress += it }

            assertEquals(listOf("nothomealone-0.3.0.apk"), cached())
            assertContentEquals(apk, File(saved.toString()).readBytes())
            val size = apk.size.toLong()
            assertEquals(DownloadProgress(received = 0, total = size), progress.first())
            assertEquals(DownloadProgress(received = size, total = size), progress.last())
            assertEquals(progress.map { it.received }.sorted(), progress.map { it.received }, "Progress only goes up")
            // The signature is checked before the APK is asked for.
            assertEquals(listOf(release.checksums.url, release.checksumsSignature.url, release.apk.url), gitHub.requested)
        }

    @Test
    fun anApkDownloadedBeforeIsDeleted() =
        runTest {
            cacheDirectory.mkdirs()
            File(cacheDirectory, "nothomealone-0.2.0.apk").writeText("an older try")
            val release = gitHub.publish("0.3.0", apk, signer)

            downloader().download(release)

            assertEquals(listOf("nothomealone-0.3.0.apk"), cached())
        }

    @Test
    fun anApkWhoseHashDiffersIsRefusedAndDeleted() =
        runTest {
            val release = SignedFixture.servedBy(gitHub)
            gitHub.files[release.apk.url] = SignedFixture.file.also { it[it.size / 2] = (it[it.size / 2].toInt() xor 1).toByte() }

            assertRefused(ReleaseVerificationFailure.HashMismatch, release, listOf(SignedFixture.key))
        }

    @Test
    fun aReleaseMissingAFileIsRefused() =
        runTest {
            listOf<(AppRelease) -> String>({ it.checksums.url }, { it.checksumsSignature.url }, { it.apk.url }).forEach { missing ->
                val release = gitHub.publish("0.3.0", apk, signer)
                gitHub.files.remove(missing(release))

                assertRefused(ReleaseVerificationFailure.MissingFile, release)
            }
        }

    @Test
    fun checksumsSignedByAKeyTheAppDoesntPinAreRefusedBeforeTheApkIsDownloaded() =
        runTest {
            val release = gitHub.publish("0.3.0", apk, TestSigner())

            assertRefused(ReleaseVerificationFailure.BadSignature, release)
            assertTrue(release.apk.url !in gitHub.requested)
        }

    @Test
    fun checksumsThatDontListTheApkAreRefused() =
        runTest {
            val release = gitHub.publish("0.3.0", apk, signer)
            val checksums = "${sha256Hex(apk)}  nothomealone-0.2.0.apk\n".encodeToByteArray()
            gitHub.files[release.checksums.url] = checksums
            gitHub.files[release.checksumsSignature.url] = signer.signatureLine(checksums).encodeToByteArray()

            assertRefused(ReleaseVerificationFailure.NotListed, release)
        }

    @Test
    fun aDownloadThatBreaksOffLeavesNoApk() =
        runTest {
            val release = gitHub.publish("0.3.0", apk, signer)
            gitHub.failing += release.apk.url

            assertFailsWith<Exception> { downloader().download(release) }
            assertEquals(emptyList(), cached())
        }

    @Test
    fun clearingTheCacheDeletesEveryApk() =
        runTest {
            cacheDirectory.mkdirs()
            File(cacheDirectory, "nothomealone-0.2.0.apk").writeText("one")
            File(cacheDirectory, "nothomealone-0.3.0.apk").writeText("two")

            cache.clear()

            assertEquals(emptyList(), cached())
            // A cache never made is already clear.
            AppUpdateCache(Path(File(directory, "never-made").path)).clear()
        }
}
