package com.nothomealone.auth

import com.nothomealone.data.api.testApiClient
import kotlinx.coroutines.test.runTest
import java.io.IOException
import javax.net.ssl.SSLHandshakeException
import kotlin.test.Test
import kotlin.test.assertEquals

class MetaCheckJvmTest {
    @Test
    fun untrustedCertificateWhenTheHandshakeFails() =
        runTest {
            val client = testApiClient { throw SSLHandshakeException("PKIX path building failed") }

            assertEquals(MetaVerdict.UntrustedCertificate, MetaCheck(client).check(testServer))
        }

    @Test
    fun untrustedCertificateWhenTheHandshakeIsTheCause() =
        runTest {
            val client = testApiClient { throw IOException("failed", SSLHandshakeException("bad certificate")) }

            assertEquals(MetaVerdict.UntrustedCertificate, MetaCheck(client).check(testServer))
        }

    @Test
    fun anOtherIoFailureIsUnreachable() =
        runTest {
            val client = testApiClient { throw java.net.ConnectException("refused") }

            assertEquals(MetaVerdict.Unreachable, MetaCheck(client).check(testServer))
        }
}
