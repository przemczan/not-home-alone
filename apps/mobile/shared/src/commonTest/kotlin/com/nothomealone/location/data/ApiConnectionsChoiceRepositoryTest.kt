package com.nothomealone.location.data

import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.testServer
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.problemJsonHeaders
import com.nothomealone.data.api.testApiClient
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.location.LocationStates
import io.ktor.client.engine.mock.MockRequestHandler
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.respondError
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull

class ApiConnectionsChoiceRepositoryTest {
    private var ownChanges = 0

    private fun repository(handler: MockRequestHandler): ApiConnectionsChoiceRepository {
        val session = MutableStateFlow<SessionState>(SessionState.SignedIn(testServer, LocationStates.annaSignedIn, Family("Nowakowie")))
        return ApiConnectionsChoiceRepository(QueryCache(), SignedInApi(testApiClient(handler = handler), session)) { ownChanges++ }
    }

    private suspend fun ApiConnectionsChoiceRepository.loaded(childId: String? = null) = choice(childId).first { it != LoadState.Loading }

    private suspend fun ApiConnectionsChoiceRepository.known(childId: String? = null): ConnectionsChoice? =
        assertIs<LoadState.Content<ConnectionsChoice?>>(loaded(childId)).data

    /** An older server has no choice, and a Child who decides chooses alone; the server failing is no such answer. */
    @Test
    fun thereIsNoChoiceOnAnOlderServerOrForAChildWhoDecides() =
        runTest {
            val forbidden = """{"type":"/problems/forbidden","title":"Forbidden","status":403}"""
            val refusing = repository { respond(forbidden, HttpStatusCode.Forbidden, problemJsonHeaders) }

            assertNull(repository { respondError(HttpStatusCode.NotFound) }.known())
            assertNull(refusing.known("m2"))
            assertIs<LoadState.Error>(refusing.loaded())
            assertIs<LoadState.Error>(repository { respondError(HttpStatusCode.InternalServerError) }.loaded("m2"))
        }

    @Test
    fun theServersAnswerToTheMembersOwnChangeShowsAndThePhoneIsAsked() =
        runTest {
            val off = """"mayKnow":false,"withoutSharing":false,"told":null,"unknownBecause":null"""
            val on = """"mayKnow":true,"withoutSharing":true,"told":[{"placeId":"p1","state":"not-at"}],"unknownBecause":null"""
            val repository =
                repository { request ->
                    val choice = if (request.method == HttpMethod.Put) on else off
                    respond("{$choice,$ASKED}", headers = headersOf(HttpHeaders.ContentType, "application/json"))
                }
            assertEquals(false, repository.known()?.mayKnow)

            repository.setMayKnow(true)

            assertEquals(
                ConnectionsChoice(
                    mayKnow = true,
                    withoutSharing = true,
                    parentDecides = false,
                    connections = listOf("Home Assistant"),
                    places = listOf(TickedPlace("Home", ToldOfPlace.NotAt)),
                    unknownBecause = null,
                ),
                repository.known(),
            )
            assertEquals(1, ownChanges)

            repository.setMayKnow(true, "m2")
            assertEquals(1, ownChanges)
        }

    private companion object {
        const val ASKED =
            """"decidedBy":"member","connections":[{"id":"c1","name":"Home Assistant"}],"places":[{"id":"p1","name":"Home","icon":"home"}]"""
    }
}
