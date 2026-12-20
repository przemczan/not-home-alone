package com.nothomealone.appupdate

import java.util.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

/** `SHA256SUMS.sig` and `SHA256SUMS` as the app reads them, on the update helper's real signed release. */
class ReleaseSignatureTest {
    private fun assertRefused(
        failure: ReleaseVerificationFailure,
        block: () -> Unit,
    ) = assertEquals(failure, assertFailsWith<ReleaseVerificationException>(block = block).failure)

    @Test
    fun aKeysIdIsTheHashOfItsRawBytes() {
        assertEquals(SignedFixture.KEY_ID, keyIdOf(SignedFixture.rawKey))
    }

    @Test
    fun theReleasesSignatureVerifies() {
        // The line by the key nobody pins is skipped.
        verifyChecksumsSignature(SignedFixture.checksums, SignedFixture.signatures, listOf(SignedFixture.key))
    }

    @Test
    fun oneChangedByteInTheChecksumsRefusesThem() {
        val checksums = SignedFixture.checksums.also { it[0] = (it[0].toInt() xor 1).toByte() }

        assertRefused(ReleaseVerificationFailure.BadSignature) {
            verifyChecksumsSignature(checksums, SignedFixture.signatures, listOf(SignedFixture.key))
        }
    }

    @Test
    fun oneChangedByteInTheSignatureRefusesIt() {
        val signatures =
            SignedFixture.signatures.lines().joinToString("\n") { line ->
                if (!line.startsWith("ed25519 ${SignedFixture.KEY_ID} ")) return@joinToString line
                val bytes = Base64.getDecoder().decode(line.substringAfterLast(' ')).also { it[10] = (it[10].toInt() xor 1).toByte() }
                "ed25519 ${SignedFixture.KEY_ID} ${Base64.getEncoder().encodeToString(bytes)}"
            }

        assertRefused(ReleaseVerificationFailure.BadSignature) {
            verifyChecksumsSignature(SignedFixture.checksums, signatures, listOf(SignedFixture.key))
        }
    }

    @Test
    fun aSignatureByNoPinnedKeyIsRefused() {
        assertRefused(ReleaseVerificationFailure.BadSignature) {
            verifyChecksumsSignature(SignedFixture.checksums, SignedFixture.signatures, listOf(TestSigner().key))
        }
        assertRefused(ReleaseVerificationFailure.BadSignature) {
            verifyChecksumsSignature(SignedFixture.checksums, SignedFixture.signatures, emptyList())
        }
    }

    @Test
    fun aPinnedKeyWhoseSignatureFailsRefusesEvenWhenAnotherVerifies() {
        // A pinned key under the other line's id, which didn't make that signature.
        val impostor = ReleaseSigningKey(SignedFixture.UNPINNED_KEY_ID, TestSigner().key.publicKeyBase64())

        assertRefused(ReleaseVerificationFailure.BadSignature) {
            verifyChecksumsSignature(SignedFixture.checksums, SignedFixture.signatures, listOf(SignedFixture.key, impostor))
        }
    }

    @Test
    fun aSignatureFileOutOfFormIsRefusedWhole() {
        val good = SignedFixture.signatures
        val ours = good.lines().first { it.startsWith("ed25519 ${SignedFixture.KEY_ID} ") }
        listOf(
            "no final newline" to good.trimEnd('\n'),
            "empty" to "",
            "a line of another form" to "$good# comment\n",
            "a blank line" to "\n$good",
            "an RSA line" to good.replace("ed25519 ${SignedFixture.UNPINNED_KEY_ID}", "rsa ${SignedFixture.UNPINNED_KEY_ID}"),
            "a short signature" to "ed25519 ${SignedFixture.KEY_ID} ${Base64.getEncoder().encodeToString(ByteArray(63))}\n",
            "a key twice" to "$ours\n$ours\n",
            "over four lines" to
                good + (1..3).joinToString("") { "ed25519 000000000000000$it ${Base64.getEncoder().encodeToString(ByteArray(64))}\n" },
            "over 4096 characters" to good + " ".repeat(4096),
        ).forEach { (why, signatures) ->
            val refused =
                assertFailsWith<ReleaseVerificationException>("$why is refused") {
                    verifyChecksumsSignature(SignedFixture.checksums, signatures, listOf(SignedFixture.key))
                }
            assertEquals(ReleaseVerificationFailure.BadSignature, refused.failure, why)
        }
    }

    @Test
    fun theChecksumsListTheFilesHash() {
        assertEquals(
            "221369d66836098e89a93c7954889c41c386c5cc602b31c9440f2c7b88dfe6e1",
            checksumOf(SignedFixture.checksums.decodeToString(), SignedFixture.FILE_NAME),
        )
        assertEquals(sha256Hex(SignedFixture.file), checksumOf(SignedFixture.checksums.decodeToString(), SignedFixture.FILE_NAME))
    }

    @Test
    fun binaryModeAndUpperCaseHashesAreRead() {
        val hash = "AB".repeat(32)

        assertEquals("ab".repeat(32), checksumOf("${"0".repeat(64)}  other.apk\n$hash *nothomealone-0.3.0.apk\n", "nothomealone-0.3.0.apk"))
    }

    @Test
    fun aFileTheChecksumsDontListIsRefused() {
        assertRefused(ReleaseVerificationFailure.NotListed) {
            checksumOf(SignedFixture.checksums.decodeToString(), "nothomealone-1.2.3.apk")
        }
        assertRefused(ReleaseVerificationFailure.NotListed) { checksumOf("not a checksums file", "nothomealone-1.2.3.apk") }
    }

    private fun ReleaseSigningKey.publicKeyBase64(): String = Base64.getEncoder().encodeToString(publicKey)
}
