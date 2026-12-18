package com.nothomealone.tasks.rewards.data

import app.cash.turbine.test
import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.testApiClient
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.client.request.HttpRequestData
import io.ktor.client.request.HttpResponseData
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Duration.Companion.seconds
import kotlin.time.Instant

class ApiRewardsRepositoryTest {
    // The client answers on its own thread, and a load again may still be asking while a test reads: each read
    // takes a snapshot.
    private val asked = MutableStateFlow(emptyList<Pair<HttpRequestData, String>>())
    private val requests: List<Pair<HttpRequestData, String>> get() = asked.value

    // Each load a second after the last, so loading again shows as a new state.
    private val queryCache =
        QueryCache(
            object : Clock {
                private var now = Instant.parse("2026-12-21T12:00:00Z")

                override fun now(): Instant = now.also { now += 1.seconds }
            },
        )
    private val repository =
        ApiRewardsRepository(
            queryCache,
            SignedInApi(
                testApiClient { request ->
                    asked.update { it + (request to request.body.toByteArray().decodeToString()) }
                    answer(request)
                },
                MutableStateFlow(
                    SessionState.SignedIn(testServer, SignedInMember("m1", "Anna Nowak", isAdmin = false), Family("Nowakowie")),
                ),
            ),
        )

    private val lastRequest: HttpRequestData get() = requests.last().first

    /** The last write, as loading again after it may have asked more since. */
    private val lastWrite: Pair<HttpRequestData, String> get() = requests.last { it.first.method != HttpMethod.Get }

    @Test
    fun theHistoryLoadsThirtyAPageOntoTheOnesLoaded() =
        runTest {
            repository.pointsHistory("m2").test {
                assertIs<LoadState.Loading>(awaitItem())
                val first = assertIs<LoadState.Content<PointsHistory>>(awaitItem()).data
                assertEquals(POINTS_HISTORY_PAGE_SIZE, first.entries.size)
                assertEquals("e0", first.entries.first().id)
                assertTrue(first.hasMore)
                assertEquals("/api/v1/rewards/points/m2/history", lastRequest.url.encodedPath)
                assertEquals(null, lastRequest.url.parameters["cursor"])

                repository.loadMorePointsHistory("m2")

                val both = assertIs<LoadState.Content<PointsHistory>>(awaitItem()).data
                assertEquals(POINTS_HISTORY_PAGE_SIZE + 2, both.entries.size)
                assertEquals("e31", both.entries.last().id)
                assertFalse(both.hasMore)
                assertEquals("page-2", lastRequest.url.parameters["cursor"])

                // The last page loaded, there is none to ask for.
                val askedBefore = requests.size
                repository.loadMorePointsHistory("m2")
                assertEquals(askedBefore, requests.size)

                // A change to the points loads the history again, as many pages as were loaded.
                repository.adjustPoints("m2", -5, "Broke the vase")
                val again = assertIs<LoadState.Content<PointsHistory>>(awaitItem()).data
                assertEquals(POINTS_HISTORY_PAGE_SIZE + 2, again.entries.size)
                assertFalse(again.hasMore)
                val historyAsked = requests.filter { (request) -> request.url.encodedPath.endsWith("/history") }
                assertEquals(listOf(null, "page-2", null, "page-2"), historyAsked.map { (request) -> request.url.parameters["cursor"] })
            }
        }

    @Test
    fun anEntryMapsEveryField() =
        runTest {
            repository.pointsHistory("m2").test {
                awaitItem()
                val entry = assertIs<LoadState.Content<PointsHistory>>(awaitItem()).data.entries.first()
                assertEquals(
                    PointsEntry(
                        id = "e0",
                        memberId = "m2",
                        kind = PointsEntryKind.TaskApproved,
                        amount = 10,
                        reason = null,
                        taskId = "t1",
                        taskTitle = "Tidy your room",
                        rewardName = null,
                        byMemberId = "m1",
                        createdAt = Instant.parse("2026-12-14T17:20:00Z"),
                    ),
                    entry,
                )
            }
        }

    @Test
    fun aChangeByHandSendsTheSignedAmountAndLoadsThePointsAgain() =
        runTest {
            repository.pointsTotals.test {
                awaitItem()
                assertEquals(listOf(PointsTotal("m2", "Ola", 45)), assertIs<LoadState.Content<List<PointsTotal>>>(awaitItem()).data)

                val entry = repository.adjustPoints("m2", -5, "Broke the vase")

                assertEquals(HttpMethod.Post, lastWrite.first.method)
                assertEquals("/api/v1/rewards/points/m2/adjustments", lastWrite.first.url.encodedPath)
                val body = Json.parseToJsonElement(lastWrite.second).jsonObject
                assertEquals(-5, body.getValue("amount").jsonPrimitive.int)
                assertEquals("Broke the vase", body.getValue("reason").jsonPrimitive.content)
                assertEquals(PointsEntryKind.ByHand, entry.kind)
                // The totals load again.
                assertIs<LoadState.Content<List<PointsTotal>>>(awaitItem())
            }
        }

    @Test
    fun buyingLoadsThePurchasesAndThePointsAgain() =
        runTest {
            repository.purchases.test {
                awaitItem()
                assertEquals(PurchaseStatus.Given, assertIs<LoadState.Content<List<Purchase>>>(awaitItem()).data.single().status)
                repository.pointsTotals.test {
                    awaitItem()
                    awaitItem()

                    val purchase = repository.buyReward("r1")

                    assertEquals("/api/v1/rewards/r1/purchases", lastWrite.first.url.encodedPath)
                    assertEquals(PurchaseStatus.Waiting, purchase.status)
                    assertIs<LoadState.Content<List<PointsTotal>>>(awaitItem())
                }
                assertIs<LoadState.Content<List<Purchase>>>(awaitItem())
            }
        }

    @Test
    fun theRewardsMapAndAChangeLoadsThemAgain() =
        runTest {
            repository.rewards.test {
                awaitItem()
                assertEquals(
                    listOf(Reward("r1", "Pick Friday's film", "", 30, active = true)),
                    assertIs<LoadState.Content<List<Reward>>>(awaitItem()).data,
                )

                repository.changeReward("r1", RewardChanges(active = false))

                assertEquals(HttpMethod.Patch, lastWrite.first.method)
                val body = Json.parseToJsonElement(lastWrite.second).jsonObject
                assertEquals(false, body.getValue("active").jsonPrimitive.boolean)
                assertIs<LoadState.Content<List<Reward>>>(awaitItem())
            }
        }

    private fun MockRequestHandleScope.answer(request: HttpRequestData): HttpResponseData {
        val path = request.url.encodedPath
        val method = request.method
        return when {
            path.endsWith("/history") -> json(history(request.url.parameters["cursor"]))
            path.endsWith("/adjustments") -> json(entryJson("e-hand", kind = "by-hand", amount = -5), HttpStatusCode.Created)
            path == "/api/v1/rewards/points" -> json("""{"totals":[{"memberId":"m2","displayName":"Ola","points":45}]}""")
            path == "/api/v1/rewards/purchases" -> json("""{"purchases":[${purchaseJson("given")}]}""")
            path.endsWith("/purchases") -> json(purchaseJson("waiting"), HttpStatusCode.Created)
            path == "/api/v1/rewards" && method == HttpMethod.Get -> json("""{"rewards":[${rewardJson()}]}""")
            else -> json(rewardJson())
        }
    }

    /** The first page holds `e0` to `e29` and points on to `page-2`, which holds `e30` and `e31`. */
    private fun history(cursor: String?): String {
        val ids = if (cursor == null) 0 until POINTS_HISTORY_PAGE_SIZE else POINTS_HISTORY_PAGE_SIZE until POINTS_HISTORY_PAGE_SIZE + 2
        val next = if (cursor == null) "\"page-2\"" else "null"
        return """{"entries":[${ids.joinToString(",") { entryJson("e$it") }}],"nextCursor":$next}"""
    }

    private fun entryJson(
        id: String,
        kind: String = "task-approved",
        amount: Int = 10,
    ): String =
        """{"id":"$id","memberId":"m2","kind":"$kind","amount":$amount,"byMemberId":"m1","createdAt":"2026-12-14T17:20:00Z",""" +
            """"reason":null,"taskId":"t1","taskTitle":"Tidy your room","purchaseId":null,"rewardName":null}"""

    private fun rewardJson(): String =
        """{"id":"r1","name":"Pick Friday's film","description":"","cost":30,"active":true,"createdBy":"m1",""" +
            """"createdAt":"2026-12-01T10:00:00Z"}"""

    private fun purchaseJson(status: String): String =
        """{"id":"p1","rewardId":"r1","rewardName":"Pick Friday's film","points":30,"memberId":"m2","status":"$status",""" +
            """"boughtAt":"2026-12-12T10:00:00Z","decidedBy":null,"decidedAt":null}"""

    private fun MockRequestHandleScope.json(
        body: String,
        status: HttpStatusCode = HttpStatusCode.OK,
    ): HttpResponseData = respond(body, status, headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()))
}
