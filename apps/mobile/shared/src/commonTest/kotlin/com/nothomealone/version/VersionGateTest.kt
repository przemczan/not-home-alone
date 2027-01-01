package com.nothomealone.version

import com.nothomealone.auth.MetaCheck
import com.nothomealone.auth.MetaVerdict
import com.nothomealone.auth.testServer
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ProblemTypes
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
import kotlin.test.assertNull
import kotlin.time.Duration.Companion.minutes
import kotlin.time.TestTimeSource

class VersionGateTest {
    private val json = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())
    private var versions = listOf("v1")
    private var offline = false
    private var checks = 0
    private var beforeAnswer: () -> Unit = {}
    private val time = TestTimeSource()

    private val gate =
        VersionGate(
            MetaCheck(
                testApiClient {
                    checks++
                    beforeAnswer()
                    if (offline) throw IOException("offline")
                    respond(
                        """{"apiVersions":[${versions.joinToString(",") { """{"version":"$it"}""" }}],"release":"1.4.2"}""",
                        headers = json,
                    )
                },
            ),
            timeSource = time,
        )

    private fun retired() = ApiProblem(ProblemTypes.API_VERSION_RETIRED, "Retired", 410)

    @Test
    fun okClosesThePromptAndKeepsTheRelease() =
        runTest {
            assertIs<MetaVerdict.Ok>(gate.check(testServer))

            assertNull(gate.prompt.value)
            assertEquals("1.4.2", gate.meta.value?.release)
        }

    @Test
    fun anOldAppOpensUpdateApp() =
        runTest {
            versions = listOf("v2")

            gate.check(testServer)

            val prompt = assertIs<VersionPrompt.UpdateApp>(gate.prompt.value)
            assertEquals(testServer, prompt.server)
            assertEquals("1.4.2", prompt.serverMeta?.release)
        }

    @Test
    fun anOldServerOpensUpdateServer() =
        runTest {
            versions = listOf("v0")

            gate.check(testServer)

            assertIs<VersionPrompt.UpdateServer>(gate.prompt.value)
        }

    @Test
    fun aLaterOkClosesThePrompt() =
        runTest {
            versions = listOf("v2")
            gate.check(testServer)
            versions = listOf("v1")

            gate.check(testServer)

            assertNull(gate.prompt.value)
        }

    @Test
    fun anOfflineCheckLeavesThePromptAsItWas() =
        runTest {
            versions = listOf("v2")
            gate.check(testServer)
            offline = true

            assertEquals(MetaVerdict.Unreachable, gate.check(testServer))

            assertIs<VersionPrompt.UpdateApp>(gate.prompt.value)
        }

    @Test
    fun anAnswerThatComesOnceTheServerIsForgottenOpensNothing() =
        runTest {
            versions = listOf("v2")
            beforeAnswer = gate::forget

            gate.check(testServer)

            assertNull(gate.prompt.value)
            assertNull(gate.meta.value)
        }

    @Test
    fun foregroundChecksTheFirstTime() =
        runTest {
            gate.onForeground(testServer)

            assertEquals(1, checks)
        }

    @Test
    fun foregroundRechecksOnlyAfterTheInterval() =
        runTest {
            gate.check(testServer)

            time += 59.minutes
            gate.onForeground(testServer)
            assertEquals(1, checks)

            time += 2.minutes
            gate.onForeground(testServer)
            assertEquals(2, checks)

            gate.onForeground(testServer)
            assertEquals(2, checks)
        }

    @Test
    fun foregroundChecksAnotherServerAtOnce() =
        runTest {
            gate.check(testServer)

            gate.onForeground(
                checkNotNull(
                    com.nothomealone.auth.ServerAddress
                        .fromSaved("other.example"),
                ),
            )

            assertEquals(2, checks)
        }

    @Test
    fun aRetiredVersionOpensUpdateApp() =
        runTest {
            gate.check(testServer)

            gate.onProblem(retired())

            val prompt = assertIs<VersionPrompt.UpdateApp>(gate.prompt.value)
            assertEquals(testServer, prompt.server)
            assertEquals("1.4.2", prompt.serverMeta?.release)
        }

    @Test
    fun aRetiredVersionBeforeAnyCheckOpensNothing() {
        gate.onProblem(retired())

        assertNull(gate.prompt.value)
    }

    @Test
    fun otherProblemsOpenNothing() =
        runTest {
            gate.check(testServer)

            gate.onProblem(ApiProblem(ProblemTypes.API_VERSION_RETIRED, "Wrong status", 400))
            gate.onProblem(ApiProblem("about:blank", "Gone", 410))
            gate.onProblem(ApiProblem("about:blank", "Not found", HttpStatusCode.NotFound.value))

            assertNull(gate.prompt.value)
        }

    @Test
    fun forgetClearsWhatWasKnown() =
        runTest {
            versions = listOf("v2")
            gate.check(testServer)

            gate.forget()

            assertNull(gate.prompt.value)
            assertNull(gate.meta.value)
            gate.onForeground(testServer)
            assertEquals(2, checks)
        }
}
