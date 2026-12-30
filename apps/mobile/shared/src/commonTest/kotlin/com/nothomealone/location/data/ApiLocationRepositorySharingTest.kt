package com.nothomealone.location.data

import app.cash.turbine.test
import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.testServer
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.testApiClient
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.location.LocationStates
import com.nothomealone.members.Member
import com.nothomealone.members.MembersQueries
import com.nothomealone.members.MembersRepository
import io.ktor.client.engine.mock.MockRequestHandler
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.respondError
import io.ktor.client.engine.mock.toByteArray
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.time.Instant

class ApiLocationRepositorySharingTest {
    private val queryCache = QueryCache()
    private val session =
        MutableStateFlow<SessionState>(SessionState.SignedIn(testServer, LocationStates.annaSignedIn, Family("Nowakowie")))

    @Test
    fun tryAgainOnTheSharingTabLoadsAFamilyListThatFailedAgain() =
        runTest {
            var offline = true
            // The family list as the app loads it, failing while offline.
            val members =
                object : MembersRepository {
                    override val members: Flow<LoadState<List<Member>>> =
                        queryCache.observe(MembersQueries.MEMBERS) {
                            if (offline) throw IllegalStateException("offline") else LocationStates.family
                        }
                }
            val repository = repository(members) { respondError(HttpStatusCode.NotFound) }

            members.members.test {
                skipItems(1)
                assertIs<LoadState.Error>(awaitItem())
                offline = false

                repository.refreshSharing()

                // Loading may be passed over: a StateFlow keeps only the latest state.
                val loaded = awaitItem().let { if (it == LoadState.Loading) awaitItem() else it }
                assertEquals(LocationStates.family, assertIs<LoadState.Content<List<Member>>>(loaded).data)
            }
        }

    /** Whether the member shares decides whether reminders about themselves can work, and no live event says so. */
    @Test
    fun aChangeOfSharingLoadsTheRemindersAgain() =
        runTest {
            var loads = 0
            val members =
                object : MembersRepository {
                    override val members: Flow<LoadState<List<Member>>> = MutableStateFlow(LoadState.Loading)
                }
            val repository = repository(members) { respond("", HttpStatusCode.NoContent) }

            queryCache.observe(LocationQueries.REMINDERS) { ++loads }.test {
                while (awaitItem() == LoadState.Loading) Unit

                repository.endTemporaryShare("share-1")

                assertEquals(2, assertIs<LoadState.Content<Int>>(awaitItem()).data)
            }
        }

    /** The switch's answer shows without loading again; a server from before the switch tells none. */
    @Test
    fun theSwitchSendsWhereItGoesAndShowsTheServersAnswer() =
        runTest {
            val sent = mutableListOf<String>()
            val members =
                object : MembersRepository {
                    override val members: Flow<LoadState<List<Member>>> = MutableStateFlow(LoadState.Loading)
                }
            val repository =
                repository(members) { request ->
                    val put = request.method == HttpMethod.Put
                    val body = request.body.toByteArray().decodeToString()
                    if (put) sent += "${request.url.encodedPath} ${body.filterNot(Char::isWhitespace)}"
                    val location = if (put) """"location":"on",""" else ""
                    respond("{$location$SETTINGS}", headers = headersOf(HttpHeaders.ContentType, "application/json"))
                }

            repository.sharing.test {
                assertEquals(LoadState.Loading, awaitItem())
                assertNull(assertIs<LoadState.Content<SharingSettings>>(awaitItem()).data.location)

                repository.changeSwitch(LocationSwitchChange.On(shareWith = listOf("m2"), temporaryShareIds = emptyList()))
                assertEquals(LocationSwitch.On, assertIs<LoadState.Content<SharingSettings>>(awaitItem()).data.location)
            }
            repository.changeSwitch(LocationSwitchChange.Paused(Instant.parse("2026-12-30T10:41:00Z")))
            repository.changeSwitch(LocationSwitchChange.Off)

            assertEquals(
                listOf(
                    """/api/v1/location/switch {"to":"on","shareWith":["m2"],"temporaryShareIds":[]}""",
                    """/api/v1/location/switch {"to":"paused","until":"2026-12-30T10:41:00Z"}""",
                    """/api/v1/location/switch {"to":"off"}""",
                ),
                sent,
            )
        }

    private fun repository(
        members: MembersRepository,
        answer: MockRequestHandler,
    ) = ApiLocationRepository(
        queryCache = queryCache,
        signedInApi = SignedInApi(testApiClient(handler = answer), session),
        membersRepository = members,
        session = session,
        tokenProvider = { "token-1" },
    )

    private companion object {
        const val SETTINGS =
            """"shareWith":["m2"],"pausedUntil":null,"stopped":false,"temporaryShares":[],"checkInRecipients":[],""" +
                """"noticeShown":true,"historyDays":7,"membersWithAccess":["m2"]"""
    }
}
