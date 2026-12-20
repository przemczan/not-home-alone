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
import io.ktor.client.engine.mock.respondError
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
            val repository =
                ApiLocationRepository(
                    queryCache = queryCache,
                    signedInApi = SignedInApi(testApiClient { respondError(HttpStatusCode.NotFound) }, session),
                    membersRepository = members,
                    session = session,
                    tokenProvider = { "token-1" },
                )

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
}
