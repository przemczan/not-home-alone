package com.nothomealone.auth

import io.ktor.client.engine.darwin.DarwinHttpRequestException
import platform.Foundation.NSURLErrorServerCertificateHasBadDate
import platform.Foundation.NSURLErrorServerCertificateHasUnknownRoot
import platform.Foundation.NSURLErrorServerCertificateNotYetValid
import platform.Foundation.NSURLErrorServerCertificateUntrusted

private val certificateErrors =
    setOf(
        NSURLErrorServerCertificateHasBadDate,
        NSURLErrorServerCertificateUntrusted,
        NSURLErrorServerCertificateHasUnknownRoot,
        NSURLErrorServerCertificateNotYetValid,
    )

internal actual fun isUntrustedCertificate(error: Throwable): Boolean =
    generateSequence(error) { it.cause }.any { cause ->
        cause is DarwinHttpRequestException && cause.origin.code in certificateErrors
    }
