package com.nothomealone.appupdate

import java.security.GeneralSecurityException
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.Signature
import java.security.spec.X509EncodedKeySpec

// The JDK's own ed25519: the desktop JVM runs the tests only (docs/mobile-app/decisions/0010).
internal actual fun ed25519Verifies(
    publicKey: ByteArray,
    signature: ByteArray,
    message: ByteArray,
): Boolean =
    try {
        val key = KeyFactory.getInstance("Ed25519").generatePublic(X509EncodedKeySpec(ED25519_SPKI_PREFIX + publicKey))
        Signature.getInstance("Ed25519").run {
            initVerify(key)
            update(message)
            verify(signature)
        }
    } catch (_: GeneralSecurityException) {
        false
    }

// The DER header of an ed25519 SubjectPublicKeyInfo, before its raw 32 bytes (RFC 8410).
private val ED25519_SPKI_PREFIX =
    byteArrayOf(0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00)

internal actual fun newSha256(): Sha256 = MessageDigestSha256(MessageDigest.getInstance("SHA-256"))

private class MessageDigestSha256(
    private val digest: MessageDigest,
) : Sha256 {
    override fun update(
        bytes: ByteArray,
        offset: Int,
        length: Int,
    ) = digest.update(bytes, offset, length)

    override fun digest(): ByteArray = digest.digest()
}
