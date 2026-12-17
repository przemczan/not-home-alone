package com.nothomealone.settings.notifications

import app.cash.turbine.test
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.profile.SignedInFixture
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import kotlinx.datetime.LocalTime
import kotlinx.serialization.json.Json
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs

class ApiNotificationSettingsRepositoryTest {
    private val directory = Files.createTempDirectory("api-notification-settings-repository-test")

    @AfterTest
    fun cleanUp() {
        directory.toFile().deleteRecursively()
    }

    private fun settingsJson(
        quietHours: String = """{"enabled":true,"from":"22:00","to":"07:00"}""",
        roomMessagePush: Boolean = false,
        emailAvailability: String = "available",
    ) = """
        {"timeZone":"Europe/Warsaw","quietHours":$quietHours,"emailAvailability":"$emailAvailability","types":[
          {"type":"backup-failed","moduleKey":null,"namespace":"notifications","labelKey":"types.backup-failed","inApp":true,"push":true,"email":true,"emailOffered":true},
          {"type":"chat.room-message","moduleKey":"chat","namespace":"chat",
           "labelKey":"notifications.roomMessage.settingsLabel","inApp":true,"push":$roomMessagePush,"email":false,"emailOffered":false}
        ]}
        """.trimIndent()

    private suspend fun TestScope.repository(
        fixture: SignedInFixture,
        emailAvailability: String = "available",
    ): ApiNotificationSettingsRepository {
        var loads = 0
        fixture.handler = { request ->
            when ("${request.method.value} ${request.url.encodedPath}") {
                "GET /api/v1/account/notification-settings" -> {
                    loads++
                    respond(settingsJson(emailAvailability = emailAvailability), headers = fixture.jsonHeaders)
                }

                "PUT /api/v1/account/notification-settings/types/chat.room-message" -> {
                    respond(settingsJson(roomMessagePush = true), headers = fixture.jsonHeaders)
                }

                "PUT /api/v1/account/notification-settings/quiet-hours" -> {
                    respond(
                        """{"type":"/problems/validation-failed","title":"Validation failed","status":400}""",
                        HttpStatusCode.BadRequest,
                        headersOf(HttpHeaders.ContentType, "application/problem+json"),
                    )
                }

                else -> {
                    respond("", HttpStatusCode.NotFound)
                }
            }
        }
        fixture.signIn()
        return ApiNotificationSettingsRepository(QueryCache(), SignedInApi(fixture.client, fixture.auth.session))
    }

    @Test
    fun loadsTheSettings() =
        runTest {
            val repository = repository(SignedInFixture(backgroundScope, directory))

            repository.settings.test {
                assertEquals(LoadState.Loading, awaitItem())
                val settings = assertIs<LoadState.Content<NotificationSettings>>(awaitItem()).data
                assertEquals("Europe/Warsaw", settings.timeZone)
                assertEquals(QuietHours(enabled = true, from = LocalTime(22, 0), to = LocalTime(7, 0)), settings.quietHours)
                assertEquals(EmailAvailability.Available, settings.emailAvailability)
                assertEquals(
                    listOf(
                        NotificationTypeSetting(
                            "backup-failed",
                            null,
                            "notifications",
                            "types.backup-failed",
                            inApp = true,
                            push = true,
                            email = true,
                            emailOffered = true,
                        ),
                        NotificationTypeSetting(
                            "chat.room-message",
                            "chat",
                            "chat",
                            "notifications.roomMessage.settingsLabel",
                            inApp = true,
                            push = false,
                            email = false,
                            emailOffered = false,
                        ),
                    ),
                    settings.types,
                )
            }
        }

    @Test
    fun eachReasonEmailCanNotBeSentIsMapped() =
        runTest {
            mapOf(
                "email-not-set" to EmailAvailability.EmailNotSet,
                "no-confirmed-email" to EmailAvailability.NoConfirmedEmail,
            ).forEach { (sent, expected) ->
                val repository = repository(SignedInFixture(backgroundScope, directory), emailAvailability = sent)

                repository.settings.test {
                    skipItems(1)
                    assertEquals(expected, assertIs<LoadState.Content<NotificationSettings>>(awaitItem()).data.emailAvailability)
                }
            }
        }

    @Test
    fun aSavedSwitchShowsTheServersAnswerWithoutLoadingAgain() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository = repository(fixture)

            repository.settings.test {
                skipItems(2)
                repository.setType("chat.room-message", inApp = true, push = true, email = false)

                val settings = assertIs<LoadState.Content<NotificationSettings>>(awaitItem()).data
                assertEquals(true, settings.types.single { it.type == "chat.room-message" }.push)
            }
            val put = fixture.requests.single { it.method == "PUT" }
            assertEquals(Json.parseToJsonElement("""{"inApp":true,"push":true,"email":false}"""), Json.parseToJsonElement(put.body))
            assertEquals(1, fixture.requests.count { it.method == "GET" })
        }

    @Test
    fun quietHoursAreSentAsTimesOfDayAndARefusalIsTheProblem() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository = repository(fixture)

            val refused =
                assertFailsWith<ApiProblemException> {
                    repository.setQuietHours(QuietHours(enabled = true, from = LocalTime(7, 5), to = LocalTime(7, 5)))
                }

            assertEquals("/problems/validation-failed", refused.problem.type)
            val put = fixture.requests.single { it.method == "PUT" }
            assertEquals(Json.parseToJsonElement("""{"enabled":true,"from":"07:05","to":"07:05"}"""), Json.parseToJsonElement(put.body))
        }
}
