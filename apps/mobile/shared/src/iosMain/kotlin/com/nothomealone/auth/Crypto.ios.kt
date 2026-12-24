package com.nothomealone.auth

import com.nothomealone.appupdate.newSha256
import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.addressOf
import kotlinx.cinterop.convert
import kotlinx.cinterop.usePinned
import platform.Security.SecRandomCopyBytes
import platform.Security.errSecSuccess
import platform.Security.kSecRandomDefault

@OptIn(ExperimentalForeignApi::class)
internal actual fun secureRandomBytes(size: Int): ByteArray {
    val bytes = ByteArray(size)
    val status = bytes.usePinned { SecRandomCopyBytes(kSecRandomDefault, size.convert(), it.addressOf(0)) }
    check(status == errSecSuccess) { "The system gave no random bytes: $status" }
    return bytes
}

internal actual fun sha256(bytes: ByteArray): ByteArray =
    newSha256().run {
        update(bytes, 0, bytes.size)
        digest()
    }
