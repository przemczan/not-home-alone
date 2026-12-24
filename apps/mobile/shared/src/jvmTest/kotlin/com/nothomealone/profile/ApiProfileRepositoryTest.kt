package com.nothomealone.profile

import app.cash.turbine.test
import com.nothomealone.auth.MemberRole
import com.nothomealone.calendar.data.CalendarQueries
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.data.upload.TusClient
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue
import kotlin.time.Instant

@OptIn(ExperimentalCoroutinesApi::class)
class ApiProfileRepositoryTest {
    private val directory = Files.createTempDirectory("api-profile-repository-test")

    @AfterTest
    fun cleanUp() {
        directory.toFile().deleteRecursively()
    }

    private fun profileJson(
        birthday: String = "null",
        language: String = "\"pl\"",
        timeZone: String = "null",
        avatarUrl: String = "null",
        pendingEmail: String = "null",
        emailConfirmationAvailable: Boolean = false,
        customColour: String = "null",
    ) = """
        {"id":"m1","username":"anna","displayName":"Anna","role":"parent","isAdmin":true,"state":"active",
         "colour":"blue","customColour":$customColour,"avatarUrl":$avatarUrl,"birthday":$birthday,
         "email":"anna@example.com","pendingEmail":$pendingEmail,"emailConfirmationAvailable":$emailConfirmationAvailable,
         "language":$language,"timeZone":$timeZone}
        """.trimIndent()

    private suspend fun TestScope.repository(
        fixture: SignedInFixture,
        profile: () -> String = { profileJson() },
        queryCache: QueryCache = QueryCache(),
    ): ApiProfileRepository {
        fixture.handler = { request ->
            when ("${request.method.value} ${request.url.encodedPath}") {
                "GET /api/v1/account/profile" -> {
                    respond(profile(), headers = fixture.jsonHeaders)
                }

                // The family settings are a Parent's: a Child is refused them, so the profile never reads them.
                "GET /api/v1/settings/family" -> {
                    respond("", HttpStatusCode.Forbidden)
                }

                "PATCH /api/v1/account/profile" -> {
                    respond("", HttpStatusCode.NoContent)
                }

                "POST /api/v1/uploads" -> {
                    respond("", HttpStatusCode.Created, headersOf(HttpHeaders.Location, "/api/v1/uploads/up-1"))
                }

                "PATCH /api/v1/uploads/up-1" -> {
                    val size = request.body.toByteArray().size
                    respond(
                        "",
                        HttpStatusCode.NoContent,
                        headersOf("Upload-Offset" to listOf("$size"), "Upload-File-Id" to listOf("file-9")),
                    )
                }

                "PUT /api/v1/account/avatar" -> {
                    respond("", HttpStatusCode.NoContent)
                }

                "DELETE /api/v1/account/avatar" -> {
                    respond("", HttpStatusCode.NoContent)
                }

                "POST /api/v1/account/email/confirmation" -> {
                    respond(profile(), headers = fixture.jsonHeaders)
                }

                else -> {
                    respond("", HttpStatusCode.NotFound)
                }
            }
        }
        fixture.signIn()
        return ApiProfileRepository(
            queryCache = queryCache,
            signedInApi = SignedInApi(fixture.client, fixture.auth.session),
            httpClient = fixture.client,
            tusClient = TusClient(fixture.client, serverOrigin = { fixture.server.origin }),
            authRepository = fixture.auth,
        )
    }

    /** The client pretty-prints its bodies, so the JSON is compared by value. */
    private fun assertJson(
        expected: String,
        actual: String,
    ) = assertEquals(Json.parseToJsonElement(expected), Json.parseToJsonElement(actual))

    /** How many times [key] loaded while watched: its first load, then each reload. */
    private fun TestScope.loadsOf(
        queryCache: QueryCache,
        key: String,
    ): StateFlow<Int> {
        val loads = MutableStateFlow(0)
        backgroundScope.launch { queryCache.observe(key) { loads.update { it + 1 } }.collect {} }
        runCurrent()
        return loads
    }

    @Test
    fun loadingCombinesTheProfileWithTheSessionsFamilyZone() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository =
                repository(
                    fixture,
                    {
                        profileJson(
                            birthday = """{"day":3,"month":7,"year":1990}""",
                            timeZone = "\"Europe/London\"",
                            avatarUrl = "\"/api/v1/files/f1\"",
                        )
                    },
                )

            repository.profile.test {
                assertEquals(LoadState.Loading, awaitItem())
                val profile = assertIs<LoadState.Content<Profile>>(awaitItem()).data
                assertEquals(
                    Profile(
                        username = "anna",
                        displayName = "Anna",
                        colour = "blue",
                        avatarUrl = "/api/v1/files/f1",
                        email = "anna@example.com",
                        pendingEmail = null,
                        emailConfirmationAvailable = false,
                        language = "pl",
                        timeZone = "Europe/London",
                        familyTimeZone = "Europe/Warsaw",
                        birthday = Birthday(day = 3, month = 7, year = 1990),
                        role = MemberRole.Parent,
                        isAdmin = true,
                    ),
                    profile,
                )
            }
        }

    @Test
    fun aCustomColourIsTheOneShown() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository = repository(fixture, { profileJson(customColour = "\"#3a7bd5\"") })

            repository.profile.test {
                skipItems(1)
                assertEquals("#3a7bd5", assertIs<LoadState.Content<Profile>>(awaitItem()).data.colour)
            }
        }

    @Test
    fun aMissingLanguageAndZoneStayNull() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository = repository(fixture, { profileJson(language = "null") })

            repository.profile.test {
                skipItems(1)
                val profile = assertIs<LoadState.Content<Profile>>(awaitItem()).data
                assertEquals(null, profile.language)
                assertEquals(null, profile.timeZone)
                assertEquals(null, profile.birthday)
            }
        }

    @Test
    fun clearingTheLanguageSendsAnExplicitNull() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository = repository(fixture)

            repository.change(ProfileChange.Language(null))

            val patch = fixture.requests.single { it.method == "PATCH" }
            assertEquals("/api/v1/account/profile", patch.path)
            assertJson("""{"language":null}""", patch.body)
            assertEquals("application/json", patch.contentType?.substringBefore(";"))
        }

    @Test
    fun aChangeReloadsTheSessionsProfile() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository = repository(fixture)

            repository.change(ProfileChange.TimeZone("Europe/Paris"))

            assertJson("""{"timeZone":"Europe/Paris"}""", fixture.requests.single { it.method == "PATCH" }.body)
            assertEquals(1, fixture.requests.count { it.method == "GET" && it.path == "/api/v1/session" })
        }

    @Test
    fun aNewBirthdayLoadsTheCalendarsBirthdaysAndEventsAgain() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val queryCache = QueryCache()
            val repository = repository(fixture, queryCache = queryCache)
            // Today's card and the calendar show them meanwhile.
            val birthdays = loadsOf(queryCache, "${CalendarQueries.BIRTHDAYS}/2026-12-21/2026-12-27")
            val occurrences = loadsOf(queryCache, "${CalendarQueries.OCCURRENCES}/2026-11-30/2027-01-03/Europe/Warsaw/all")

            repository.change(ProfileChange.BirthdayChange(Birthday(day = 22, month = 12)))
            runCurrent()

            assertEquals(2, birthdays.value)
            assertEquals(2, occurrences.value)
        }

    @Test
    fun aNewNameIsSentAlone() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository = repository(fixture)

            repository.change(ProfileChange.DisplayName("Ania"))

            assertJson("""{"displayName":"Ania"}""", fixture.requests.single { it.method == "PATCH" }.body)
        }

    @Test
    fun aPickedColourIsSentAsTheCustomColour() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository = repository(fixture)

            repository.change(ProfileChange.Colour("#3A7BD5"))

            assertJson("""{"customColour":"#3a7bd5"}""", fixture.requests.single { it.method == "PATCH" }.body)
        }

    @Test
    fun aBirthdayWithoutAYearLeavesTheYearOut() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository = repository(fixture)

            repository.change(ProfileChange.BirthdayChange(Birthday(day = 5, month = 11)))

            assertJson("""{"birthday":{"day":5,"month":11}}""", fixture.requests.single { it.method == "PATCH" }.body)
        }

    @Test
    fun aBirthdayWithAYearSendsIt() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository = repository(fixture)

            repository.change(ProfileChange.BirthdayChange(Birthday(day = 5, month = 11, year = 1985)))

            assertJson("""{"birthday":{"day":5,"month":11,"year":1985}}""", fixture.requests.single { it.method == "PATCH" }.body)
        }

    @Test
    fun removingTheBirthdaySendsNull() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository = repository(fixture)

            repository.change(ProfileChange.BirthdayChange(null))

            assertJson("""{"birthday":null}""", fixture.requests.single { it.method == "PATCH" }.body)
        }

    @Test
    fun aPhotoIsUploadedThenMadeTheAvatar() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository = repository(fixture)
            val jpeg = byteArrayOf(1, 2, 3, 4, 5)

            repository.setPhoto(jpeg)

            val uploads = fixture.requests.filter { it.path.startsWith("/api/v1/uploads") || it.path == "/api/v1/account/avatar" }
            assertEquals(
                listOf("POST /api/v1/uploads", "PATCH /api/v1/uploads/up-1", "PUT /api/v1/account/avatar"),
                uploads.map { "${it.method} ${it.path}" },
            )
            assertEquals("5", uploads[0].headers["Upload-Length"])
            assertJson("""{"fileId":"file-9"}""", uploads[2].body)
        }

    @Test
    fun removingThePhotoDeletesTheAvatar() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository = repository(fixture)

            repository.removePhoto()

            assertEquals(1, fixture.requests.count { it.method == "DELETE" && it.path == "/api/v1/account/avatar" })
        }

    @Test
    fun theAddressWaitingToBeConfirmedIsMapped() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository =
                repository(
                    fixture,
                    {
                        profileJson(
                            pendingEmail = """{"address":"anna@new.example","linkExpiresAt":"2026-12-17T10:00:00.000Z"}""",
                            emailConfirmationAvailable = true,
                        )
                    },
                )

            repository.profile.test {
                skipItems(1)
                val profile = assertIs<LoadState.Content<Profile>>(awaitItem()).data
                assertEquals(PendingEmail("anna@new.example", Instant.parse("2026-12-17T10:00:00Z")), profile.pendingEmail)
                assertTrue(profile.emailConfirmationAvailable)
            }
        }

    @Test
    fun anAddressBeforeItsFirstLinkHasNoExpiry() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository = repository(fixture, { profileJson(pendingEmail = """{"address":"anna@new.example","linkExpiresAt":null}""") })

            repository.profile.test {
                skipItems(1)
                val profile = assertIs<LoadState.Content<Profile>>(awaitItem()).data
                assertEquals(PendingEmail("anna@new.example", null), profile.pendingEmail)
                assertFalse(profile.emailConfirmationAvailable)
            }
        }

    @Test
    fun sendingAConfirmationPostsThenLoadsTheProfileAgain() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            var linkExpiresAt = "null"
            val repository =
                repository(fixture, { profileJson(pendingEmail = """{"address":"anna@new.example","linkExpiresAt":$linkExpiresAt}""") })

            repository.profile.test {
                skipItems(1)
                assertEquals(null, assertIs<LoadState.Content<Profile>>(awaitItem()).data.pendingEmail?.linkExpiresAt)
                linkExpiresAt = "\"2026-12-17T10:00:00.000Z\""

                repository.sendEmailConfirmation()

                val reloaded = assertIs<LoadState.Content<Profile>>(awaitItem()).data
                assertEquals(Instant.parse("2026-12-17T10:00:00Z"), reloaded.pendingEmail?.linkExpiresAt)
            }
            val confirmation = fixture.requests.single { it.path == "/api/v1/account/email/confirmation" }
            assertEquals("POST", confirmation.method)
            assertEquals(1, fixture.requests.count { it.method == "GET" && it.path == "/api/v1/session" })
        }
}
