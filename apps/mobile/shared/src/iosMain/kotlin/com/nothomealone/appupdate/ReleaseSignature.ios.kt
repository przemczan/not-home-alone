package com.nothomealone.appupdate

import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.Pinned
import kotlinx.cinterop.addressOf
import kotlinx.cinterop.convert
import kotlinx.cinterop.reinterpret
import kotlinx.cinterop.sizeOf
import kotlinx.cinterop.usePinned
import platform.CoreCrypto.CC_SHA256_CTX
import platform.CoreCrypto.CC_SHA256_DIGEST_LENGTH
import platform.CoreCrypto.CC_SHA256_Final
import platform.CoreCrypto.CC_SHA256_Init
import platform.CoreCrypto.CC_SHA256_Update

// The iOS app has no in-app updater, so no release is ever trusted here (docs/mobile-app/decisions/0033).
internal actual fun ed25519Verifies(
    publicKey: ByteArray,
    signature: ByteArray,
    message: ByteArray,
): Boolean = false

internal actual fun newSha256(): Sha256 = CommonCryptoSha256()

/** Its state is held in Kotlin memory, pinned for each call, so there is none to free. */
@OptIn(ExperimentalForeignApi::class)
private class CommonCryptoSha256 : Sha256 {
    private val state = ByteArray(sizeOf<CC_SHA256_CTX>().convert())

    init {
        state.usePinned { CC_SHA256_Init(it.context) }
    }

    override fun update(
        bytes: ByteArray,
        offset: Int,
        length: Int,
    ) {
        // A pinned array's end has no address.
        if (length == 0) return
        state.usePinned { pinnedState ->
            bytes.usePinned { CC_SHA256_Update(pinnedState.context, it.addressOf(offset), length.convert()) }
        }
    }

    override fun digest(): ByteArray {
        val digest = ByteArray(CC_SHA256_DIGEST_LENGTH)
        state.usePinned { pinnedState ->
            digest.usePinned { CC_SHA256_Final(it.addressOf(0).reinterpret(), pinnedState.context) }
        }
        return digest
    }

    private val Pinned<ByteArray>.context get() = addressOf(0).reinterpret<CC_SHA256_CTX>()
}
