package com.nothomealone.auth

import java.security.cert.CertificateException
import javax.net.ssl.SSLHandshakeException
import javax.net.ssl.SSLPeerUnverifiedException

// OkHttp reports an unknown authority, an expired or self-signed certificate or a name mismatch as one of
// these, often wrapping the certificate's own exception.
internal actual fun isUntrustedCertificate(error: Throwable): Boolean =
    generateSequence(error) { it.cause }.any { cause ->
        cause is SSLHandshakeException || cause is SSLPeerUnverifiedException || cause is CertificateException
    }
