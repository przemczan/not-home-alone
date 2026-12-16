package com.nothomealone.auth

import com.nothomealone.data.api.testApiClient
import io.ktor.client.engine.mock.respond
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import kotlinx.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs

class MetaCheckTest {
    private val json = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())

    private fun metaBody(vararg versions: String) =
        """{"apiVersions":[${versions.joinToString(",") { """{"version":"$it"}""" }}],"release":"1.4.2","extra":true}"""

    private fun check(handler: io.ktor.client.engine.mock.MockRequestHandler) = MetaCheck(testApiClient(handler = handler))

    @Test
    fun okWhenTheServerSharesAVersion() =
        runTest {
            var path: String? = null
            val verdict =
                check { request ->
                    path = request.url.encodedPath
                    respond(metaBody("v1", "v2"), headers = json)
                }.check(testServer)

            assertEquals("/api/meta", path)
            val ok = assertIs<MetaVerdict.Ok>(verdict)
            assertEquals("1.4.2", ok.meta.release)
            assertEquals(listOf("v1", "v2"), ok.meta.apiVersions.map { it.version })
        }

    @Test
    fun appTooOldWhenTheServerHasOnlyNewerVersions() =
        runTest {
            val verdict = check { respond(metaBody("v2", "v3"), headers = json) }.check(testServer)

            assertIs<MetaVerdict.AppTooOld>(verdict)
        }

    @Test
    fun serverTooOldWhenTheServerHasOnlyOlderVersions() =
        runTest {
            val client = testApiClient { respond(metaBody("v0"), headers = json) }

            val verdict = MetaCheck(client, appVersions = listOf("v1")).check(testServer)

            assertIs<MetaVerdict.ServerTooOld>(verdict)
        }

    @Test
    fun unreachableWhenTheConnectionFails() =
        runTest {
            val verdict = check { throw IOException("no route to host") }.check(testServer)

            assertEquals(MetaVerdict.Unreachable, verdict)
        }

    @Test
    fun notNotHomeAloneOnAnErrorStatus() =
        runTest {
            val verdict = check { respond("", HttpStatusCode.NotFound) }.check(testServer)

            assertEquals(MetaVerdict.NotNotHomeAlone, verdict)
        }

    @Test
    fun notNotHomeAloneOnABodyThatIsNotMeta() =
        runTest {
            assertEquals(MetaVerdict.NotNotHomeAlone, check { respond("<html>hi</html>", headers = json) }.check(testServer))
            assertEquals(MetaVerdict.NotNotHomeAlone, check { respond("""{"hello":"world"}""", headers = json) }.check(testServer))
            assertEquals(MetaVerdict.NotNotHomeAlone, check { respond(metaBody(), headers = json) }.check(testServer))
        }
}
