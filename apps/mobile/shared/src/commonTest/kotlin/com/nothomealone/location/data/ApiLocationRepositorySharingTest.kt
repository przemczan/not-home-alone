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
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.respondError
import io.ktor.client.request.HttpResponseData
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs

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

    private fun repository(
        members: MembersRepository,
        answer: suspend MockRequestHandleScope.() -> HttpResponseData,
    ) = ApiLocationRepository(
        queryCache = queryCache,
        signedInApi = SignedInApi(testApiClient { answer() }, session),
        membersRepository = members,
        session = session,
        tokenProvider = { "token-1" },
    )
}
