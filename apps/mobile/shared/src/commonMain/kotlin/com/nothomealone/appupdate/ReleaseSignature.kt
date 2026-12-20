package com.nothomealone.appupdate

import kotlin.io.encoding.Base64

/**
 * A release signing key the app trusts, pinned from deploy/keys/release-signing/ when it is built: [id] is
 * the first 16 hex digits of the SHA-256 of its raw 32 bytes, [publicKeyBase64] those bytes in base64.
 */
class ReleaseSigningKey(
    val id: String,
    publicKeyBase64: String,
) {
    val publicKey: ByteArray = Base64.decode(publicKeyBase64)
}

/** Why a release's files can't be trusted. */
class ReleaseVerificationException(
    val failure: ReleaseVerificationFailure,
    message: String,
) : Exception(message)

enum class ReleaseVerificationFailure {
    /** The release lacks one of its files, or GitHub didn't hand it over. */
    MissingFile,

    /** `SHA256SUMS.sig` is out of form, signed by no pinned key, or a pinned key's signature doesn't verify. */
    BadSignature,

    /** `SHA256SUMS` is out of form, or doesn't list the APK. */
    NotListed,

    /** The APK's SHA-256 isn't the one `SHA256SUMS` lists. */
    HashMismatch,
}

/**
 * Checks `SHA256SUMS.sig` over [checksums]'s exact bytes as a server's update helper does
 * (packages/update-helper/src/release/signatures.ts): every line must be `ed25519 <key id> <base64 of 64
 * bytes>`, lines by keys not in [pinnedKeys] are skipped, and at least one pinned key must verify with none
 * failing. Throws [ReleaseVerificationException] otherwise.
 */
fun verifyChecksumsSignature(
    checksums: ByteArray,
    signatures: String,
    pinnedKeys: List<ReleaseSigningKey>,
) {
    val trusted =
        parseSignatures(signatures).mapNotNull { signature ->
            pinnedKeys.firstOrNull { it.id == signature.keyId }?.let { key -> key to signature }
        }
    if (trusted.isEmpty()) throw badSignature("$CHECKSUMS_SIGNATURE_NAME holds no signature by a pinned key")
    val failed = trusted.filterNot { (key, signature) -> ed25519Verifies(key.publicKey, signature.bytes, checksums) }
    if (failed.isNotEmpty()) {
        throw badSignature("The signature by ${failed.joinToString { it.first.id }} doesn't verify")
    }
}

/** The SHA-256 [checksums] lists for [fileName], in lower-case hex; throws when it lists none. */
fun checksumOf(
    checksums: String,
    fileName: String,
): String =
    checksums
        .lineSequence()
        .mapNotNull { checksumLine.matchEntire(it) }
        .firstOrNull { it.groupValues[2] == fileName }
        ?.groupValues
        ?.get(1)
        ?.lowercase()
        ?: throw ReleaseVerificationException(ReleaseVerificationFailure.NotListed, "$CHECKSUMS_NAME doesn't list $fileName")

// sha256sum's format: the hash, then two spaces in text mode or a space and * in binary mode, then the name.
private val checksumLine = Regex("""([0-9a-fA-F]{64}) [ *](.+)""")

private class Signature(
    val keyId: String,
    val bytes: ByteArray,
)

private val signatureLine = Regex("""ed25519 ([0-9a-f]{16}) ([A-Za-z0-9+/]+={0,2})""")
private const val MAX_SIGNATURES = 4
private const val MAX_SIGNATURES_LENGTH = 4096
private const val SIGNATURE_BYTES = 64

// Strict, as the update helper reads it: any line out of form refuses the whole file.
private fun parseSignatures(text: String): List<Signature> {
    if (text.length > MAX_SIGNATURES_LENGTH) throw badSignature("$CHECKSUMS_SIGNATURE_NAME is too long")
    if (text.isEmpty() || !text.endsWith("\n")) throw badSignature("$CHECKSUMS_SIGNATURE_NAME must hold lines, each ending in a newline")
    val signatures = text.dropLast(1).split("\n").mapIndexed(::signatureAt)
    if (signatures.size > MAX_SIGNATURES) throw badSignature("$CHECKSUMS_SIGNATURE_NAME holds over $MAX_SIGNATURES lines")
    if (signatures.distinctBy { it.keyId }.size != signatures.size) throw badSignature("$CHECKSUMS_SIGNATURE_NAME signs with a key twice")
    return signatures
}

private fun signatureAt(
    index: Int,
    line: String,
): Signature {
    val match = signatureLine.matchEntire(line)
    val bytes = match?.let { runCatching { Base64.decode(it.groupValues[2]) }.getOrNull() }
    if (match == null || bytes == null || bytes.size != SIGNATURE_BYTES || Base64.encode(bytes) != match.groupValues[2]) {
        throw badSignature("$CHECKSUMS_SIGNATURE_NAME line ${index + 1} is not \"ed25519 <key id> <base64 of 64 bytes>\"")
    }
    return Signature(keyId = match.groupValues[1], bytes = bytes)
}

private fun badSignature(message: String) = ReleaseVerificationException(ReleaseVerificationFailure.BadSignature, message)

/** Whether [signature] is [publicKey]'s ed25519 signature over [message]; [publicKey] is the raw 32 bytes. */
internal expect fun ed25519Verifies(
    publicKey: ByteArray,
    signature: ByteArray,
    message: ByteArray,
): Boolean

/** A SHA-256 fed a part at a time, for an APK too large to hold in memory. */
internal interface Sha256 {
    fun update(
        bytes: ByteArray,
        offset: Int,
        length: Int,
    )

    fun digest(): ByteArray
}

internal expect fun newSha256(): Sha256
