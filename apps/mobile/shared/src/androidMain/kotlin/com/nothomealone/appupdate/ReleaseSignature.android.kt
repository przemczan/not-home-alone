package com.nothomealone.appupdate

import com.google.crypto.tink.subtle.Ed25519Verify
import java.security.GeneralSecurityException
import java.security.MessageDigest

// Tink's, as Android's own provider has ed25519 only from Android 13 and the app runs from Android 8.
internal actual fun ed25519Verifies(
    publicKey: ByteArray,
    signature: ByteArray,
    message: ByteArray,
): Boolean =
    try {
        Ed25519Verify(publicKey).verify(signature, message)
        true
    } catch (_: GeneralSecurityException) {
        false
    } catch (_: IllegalArgumentException) {
        // A key that isn't 32 bytes.
        false
    }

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
