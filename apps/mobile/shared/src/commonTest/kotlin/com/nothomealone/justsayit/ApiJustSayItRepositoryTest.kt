package com.nothomealone.justsayit

import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.testServer
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.problemJsonHeaders
import com.nothomealone.data.api.testApiClient
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.location.LocationStates
import com.nothomealone.modules.SuggestedPerson
import com.nothomealone.modules.Suggestion
import io.ktor.client.engine.mock.MockRequestHandler
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.respondError
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs

class ApiJustSayItRepositoryTest {
    private val json = headersOf(HttpHeaders.ContentType, "application/json")

    private fun repository(handler: MockRequestHandler): ApiJustSayItRepository {
        val session = MutableStateFlow<SessionState>(SessionState.SignedIn(testServer, LocationStates.annaSignedIn, Family("Nowakowie")))
        return ApiJustSayItRepository(QueryCache(), SignedInApi(testApiClient(handler = handler), session))
    }

    private suspend fun offerFrom(handler: MockRequestHandler): JustSayItOffer? =
        assertIs<LoadState.Content<JustSayItOffer?>>(repository(handler).offer.first { it != LoadState.Loading }).data

    @Test
    fun itIsOfferedOnlyWithAProviderOnAServerThatKnowsIt() =
        runTest {
            val off = """{"available":false,"kinds":[],"sentTo":null,"needsAdmin":false}"""
            val claude = """{"available":true,"kinds":["task"],"sentTo":{"receiver":"claude","host":null},"needsAdmin":false}"""
            val home = """{"available":true,"kinds":["task"],"sentTo":{"receiver":"home-network","host":null},"needsAdmin":true}"""

            assertEquals(null, offerFrom { respondError(HttpStatusCode.NotFound) })
            assertEquals(null, offerFrom { respond(off, headers = json) })
            assertEquals(JustSayItOffer(SentenceReceiver.Claude, needsAdmin = false), offerFrom { respond(claude, headers = json) })
            assertEquals(JustSayItOffer(SentenceReceiver.HomeNetwork, needsAdmin = true), offerFrom { respond(home, headers = json) })
        }

    @Test
    fun everyKindOfSuggestionIsRead() =
        runTest {
            val answer =
                """{"suggestions":[
                {"kind":"event","title":"Dentist","place":"","allDay":false,"start":"2026-12-28T17:00","end":"2026-12-28T18:00",
                "timeZone":"Europe/Warsaw","people":[{"name":"Anna","memberId":"3f1c1c7e-8a53-4d0e-9a55-0c1f5a6b7c8d"}]},
                {"kind":"shopping-item","name":"Milk","quantity":2,"unit":"l"},
                {"kind":"task","title":"Call the plumber","dueDate":"2026-12-29","dueTime":null,"person":{"name":"Kasia","memberId":null}}
                ]}"""

            assertEquals(
                listOf(
                    Suggestion.Event(
                        title = "Dentist",
                        place = "",
                        time =
                            Suggestion.EventTime.Timed(
                                LocalDateTime(2026, 12, 28, 17, 0),
                                LocalDateTime(2026, 12, 28, 18, 0),
                                "Europe/Warsaw",
                            ),
                        people = listOf(SuggestedPerson("Anna", "3f1c1c7e-8a53-4d0e-9a55-0c1f5a6b7c8d")),
                    ),
                    Suggestion.ShoppingItem("Milk", 2.0, "l"),
                    Suggestion.Task("Call the plumber", LocalDate(2026, 12, 29), null, SuggestedPerson("Kasia", null)),
                ),
                repository { respond(answer, headers = json) }.suggestionsIn("…", SentenceReceiver.Claude),
            )
        }

    @Test
    fun aFailureSaysWhatTheMemberCanDo() =
        runTest {
            suspend fun failureOf(handler: MockRequestHandler) =
                assertFailsWith<SayingFailedException> { repository(handler).suggestionsIn("milk", SentenceReceiver.Claude) }.failure

            suspend fun failureOf(
                type: String,
                status: HttpStatusCode,
            ) = failureOf { respond("""{"type":"/problems/$type","title":"No","status":${status.value}}""", status, problemJsonHeaders) }

            assertEquals(SayingFailure.NothingFound, failureOf { respond("""{"suggestions":[]}""", headers = json) })
            assertEquals(SayingFailure.Off, failureOf("ai-provider-off", HttpStatusCode.Conflict))
            assertEquals(SayingFailure.ProviderChanged, failureOf("ai-provider-changed", HttpStatusCode.Conflict))
            assertEquals(SayingFailure.NeedsAdmin, failureOf("ai-provider-needs-admin", HttpStatusCode.ServiceUnavailable))
            assertEquals(SayingFailure.NotUsable, failureOf("ai-answer-not-usable", HttpStatusCode.BadGateway))
            assertEquals(SayingFailure.TooManyTries, failureOf("rate-limited", HttpStatusCode.TooManyRequests))
            assertEquals(SayingFailure.NotAnswering, failureOf("ai-provider-not-answering", HttpStatusCode.ServiceUnavailable))
        }
}
