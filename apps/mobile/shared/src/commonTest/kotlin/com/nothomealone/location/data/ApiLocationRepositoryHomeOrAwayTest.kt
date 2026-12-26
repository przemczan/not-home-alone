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
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import io.ktor.client.engine.mock.MockRequestHandler
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.respondError
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull

class ApiLocationRepositoryHomeOrAwayTest {
    private fun repository(handler: MockRequestHandler): ApiLocationRepository {
        val session = MutableStateFlow<SessionState>(SessionState.SignedIn(testServer, LocationStates.annaSignedIn, Family("Nowakowie")))
        return ApiLocationRepository(
            queryCache = QueryCache(),
            signedInApi = SignedInApi(testApiClient(handler = handler), session),
            membersRepository =
                object : MembersRepository {
                    override val members: Flow<LoadState<List<Member>>> = flowOf(LoadState.Loading)
                },
            session = session,
            tokenProvider = { "token-1" },
        )
    }

    private suspend fun ApiLocationRepository.loaded(childId: String? = null) = homeOrAway(childId).first { it != LoadState.Loading }

    @Test
    fun anOlderServerHasNoChoice() =
        runTest {
            val repository = repository { respondError(HttpStatusCode.NotFound) }

            assertNull(assertIs<LoadState.Content<HomeOrAwayChoice?>>(repository.loaded()).data)
            assertNull(assertIs<LoadState.Content<HomeOrAwayChoice?>>(repository.loaded("m2")).data)
        }

    /** A Child who decides about their own location chooses alone; the server failing is no such answer. */
    @Test
    fun aParentHasNoChoiceForAChildWhoDecides() =
        runTest {
            val forbidden = """{"type":"/problems/forbidden","title":"Forbidden","status":403}"""
            val refusing = repository { respond(forbidden, HttpStatusCode.Forbidden, problemJsonHeaders) }
            val failing = repository { respondError(HttpStatusCode.InternalServerError) }

            assertNull(assertIs<LoadState.Content<HomeOrAwayChoice?>>(refusing.loaded("m2")).data)
            assertIs<LoadState.Error>(failing.loaded("m2"))
        }

    @Test
    fun theServersAnswerToAChangeShows() =
        runTest {
            fun answer(
                on: Boolean,
                told: String,
            ) = """{"connectionsMayKnow":$on,"decidedBy":"member",$told,"connections":[{"id":"c1","name":"Home Assistant"}]}"""
            val repository =
                repository { request ->
                    val told = if (request.method == HttpMethod.Put) """"state":"unknown","unknownBecause":"no-home"""" else NOT_TOLD
                    val json = headersOf(HttpHeaders.ContentType, "application/json")
                    respond(answer(request.method == HttpMethod.Put, told), headers = json)
                }
            assertEquals(false, assertIs<LoadState.Content<HomeOrAwayChoice?>>(repository.loaded()).data?.connectionsMayKnow)

            repository.setHomeOrAway(true)

            assertEquals(
                HomeOrAwayChoice(
                    connectionsMayKnow = true,
                    parentDecides = false,
                    state = HomeOrAway.Unknown,
                    unknownBecause = UnknownBecause.NoHome,
                    connections = listOf("Home Assistant"),
                ),
                assertIs<LoadState.Content<HomeOrAwayChoice?>>(repository.loaded()).data,
            )
        }

    private companion object {
        const val NOT_TOLD = """"state":null,"unknownBecause":null"""
    }
}
