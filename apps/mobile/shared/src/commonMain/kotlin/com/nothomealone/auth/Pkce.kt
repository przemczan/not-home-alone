package com.nothomealone.auth

import kotlin.io.encoding.Base64

/** A PKCE pair (RFC 7636): the verifier stays on the phone, the S256 challenge goes to the browser. */
data class PkcePair(
    val verifier: String,
    val challenge: String,
)

/** Makes the random values of the app's sign-in (accounts-and-access 0016, architecture 0007). */
object Pkce {
    private const val RANDOM_BYTES = 32
    private val base64Url = Base64.UrlSafe.withPadding(Base64.PaddingOption.ABSENT)

    /** A new pair: 32 random bytes as base64url (43 characters) and its S256 challenge. */
    fun newPair(): PkcePair = pairFor(newRandomValue())

    /** The pair for [verifier], with `BASE64URL(SHA256(ASCII(verifier)))` as the challenge. */
    fun pairFor(verifier: String): PkcePair =
        PkcePair(verifier = verifier, challenge = base64Url.encode(sha256(verifier.encodeToByteArray())))

    /** 32 random bytes as base64url, for the verifier and for `state`. */
    fun newRandomValue(): String = base64Url.encode(secureRandomBytes(RANDOM_BYTES))
}

/** [size] bytes from the platform's cryptographically secure random generator. */
internal expect fun secureRandomBytes(size: Int): ByteArray

internal expect fun sha256(bytes: ByteArray): ByteArray
