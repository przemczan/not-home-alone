package com.nothomealone.location.phone

import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.testApiClient
import com.nothomealone.shoppinglist.respondJson
import com.nothomealone.shoppinglist.respondProblem
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.toByteArray
import io.ktor.client.request.HttpRequestData
import io.ktor.client.request.HttpResponseData
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals

class PositionUploaderTest {
    private val session = MutableStateFlow<SessionState>(signedInAs())
    private var answer: suspend MockRequestHandleScope.(HttpRequestData) -> HttpResponseData = { respondJson(STORED) }
    private val sent = mutableListOf<String>()
    private val client =
        testApiClient { request ->
            sent += "${request.method.value} ${request.url.encodedPath} ${request.body.toByteArray().decodeToString()}"
            answer(request)
        }
    private val uploader = PositionUploader(ApiLocationPhoneApi(SignedInApi(client, session)))

    private val position =
        QueuedPositionEntity(
            id = "p1",
            latitude = 52.2,
            longitude = 21.0,
            accuracyM = 12.5,
            recordedAt = START.toEpochMilliseconds(),
            mode = LocationMode.Moving.wire,
            moving = true,
            batteryPercent = 80,
        )

    @Test
    fun sendsTheBatchAndReadsTheAnswer() =
        runTest {
            answer = {
                respondJson("""{"refused":[{"id":"p1","reason":"too-old"}],"watched":true,"sharing":"paused"}""")
            }

            val result = uploader.upload(listOf(position))

            assertEquals(UploadAnswer.Stored(mapOf("p1" to "too-old"), watched = true, sharing = OwnSharing.Paused), result)
            val (method, path, body) = sent.single().split(" ", limit = 3)
            assertEquals("POST /api/v1/location/positions", "$method $path")
            assertEquals(
                Json.parseToJsonElement(
                    """{"positions":[{"id":"p1","recordedAt":"2026-12-16T10:00:00Z","latitude":52.2,"longitude":21.0,
                      |"accuracyM":12.5,"mode":"moving","moving":true,"batteryPercent":80}]}
                    """.trimMargin(),
                ),
                Json.parseToJsonElement(body),
            )
        }

    @Test
    fun aServerOlderThanMovingGetsTheBatchWithoutIt() =
        runTest {
            answer = { if (sent.size == 1) respondProblem(422, "/problems/validation-failed") else respondJson(STORED) }

            val result = uploader.upload(listOf(position))

            assertEquals(UploadAnswer.Stored(emptyMap(), watched = false, sharing = OwnSharing.On), result)
            assertEquals(listOf(true, false), sent.map { "\"moving\":" in it })
        }

    @Test
    fun aServerOlderThanSilentAtRestStillLearnsWhetherThePhoneMoved() =
        runTest {
            answer = { if (sent.size == 1) respondProblem(422, "/problems/validation-failed") else respondJson(STORED) }

            uploader.upload(listOf(position.copy(silentAtRest = true)))

            assertEquals(listOf(true, false), sent.map { "\"silentAtRest\":" in it })
            assertEquals(listOf(true, true), sent.map { "\"moving\":" in it })
        }

    @Test
    fun namesWhatEachProblemMeans() =
        runTest {
            val cases =
                listOf(
                    422 to "/problems/validation-failed" to UploadAnswer.Malformed,
                    401 to "/problems/sign-in-required" to UploadAnswer.SignedOut,
                    403 to "/problems/module-permission-too-low" to UploadAnswer.NoEdit,
                    403 to "/problems/mobile-app-only" to UploadAnswer.NoEdit,
                    404 to "/problems/module-switched-off" to UploadAnswer.ModuleSwitchedOff,
                    404 to "about:blank" to UploadAnswer.Retry,
                    408 to "about:blank" to UploadAnswer.Retry,
                    429 to "/problems/rate-limited" to UploadAnswer.Retry,
                    500 to "about:blank" to UploadAnswer.Retry,
                    503 to "about:blank" to UploadAnswer.Retry,
                    409 to "/problems/conflict" to UploadAnswer.Retry,
                )
            for ((problem, expected) in cases) {
                answer = { respondProblem(problem.first, problem.second) }
                assertEquals(expected, uploader.upload(listOf(position)), "$problem")
            }
        }

    @Test
    fun retriesWithoutAnAnswer() =
        runTest {
            answer = { throw IOException("No route to host") }

            assertEquals(UploadAnswer.Retry, uploader.upload(listOf(position)))
        }

    @Test
    fun signedOutWithoutASession() =
        runTest {
            session.value = SessionState.SignedOut(signedInAs().server)

            assertEquals(UploadAnswer.SignedOut, uploader.upload(listOf(position)))
            assertEquals(emptyList(), sent)
        }

    private companion object {
        const val STORED = """{"refused":[],"watched":false,"sharing":"on"}"""
    }
}
