package com.nothomealone.shoppinglist

import app.cash.turbine.test
import com.nothomealone.api.models.ListModules200ResponseModulesInner.Permission
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.local.AppDatabaseCleaner
import com.nothomealone.shoppinglist.data.ListScreenData
import com.nothomealone.shoppinglist.data.ListsScreenData
import com.nothomealone.shoppinglist.data.NeedsConnectionException
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.data.SendOutcome
import com.nothomealone.shoppinglist.data.ShoppingQueries
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs

class ApiShoppingRepositoryTest {
    private val directory = Files.createTempDirectory("api-shopping-repository-test")
    private val fixtures = mutableListOf<ShoppingFixture>()

    @AfterTest
    fun cleanUp() {
        fixtures.forEach { it.close() }
        directory.toFile().deleteRecursively()
    }

    /** The server has a pinned "Weekly shop" with milk, and a "Party" list. */
    private suspend fun TestScope.fixture(): ShoppingFixture {
        val fixture = ShoppingFixture(backgroundScope, directory).also { fixtures += it }
        fixture.signedIn.handler = { request ->
            when ("${request.method.value} ${request.url.encodedPath}") {
                "GET /api/v1/shopping-list/lists" -> {
                    respondJson("""{"lists":[${listJson(pinned = true)},${listJson(id = "l2", name = "Party", open = 0)}]}""")
                }

                "GET /api/v1/shopping-list/lists/l1" -> {
                    respondJson("""{"list":${listJson(pinned = true)},"items":[${itemJson()}]}""")
                }

                "PUT /api/v1/shopping-list/items/i1/bought" -> {
                    respondJson(itemJson(boughtBy = "m1"))
                }

                else -> {
                    respond("", HttpStatusCode.NotFound)
                }
            }
        }
        fixture.signedIn.signIn()
        return fixture
    }

    @Test
    fun offlineTheListsComeFromThePhonesCopy() =
        runTest {
            val fixture = fixture()
            val repository = fixture.repository()

            repository.lists.test {
                assertEquals(LoadState.Loading, awaitItem())
                val online = assertIs<LoadState.Content<ListsScreenData>>(awaitItem()).data
                assertEquals(false, online.fromOfflineCopy)

                fixture.network.network.value = null
                fixture.queryCache.invalidate(ShoppingQueries.ROOT)

                val offline = assertIs<LoadState.Content<ListsScreenData>>(awaitItem()).data
                assertEquals(true, offline.fromOfflineCopy)
                assertEquals(online.lists, offline.lists)
            }
        }

    @Test
    fun aPinnedListOpensOfflineWithItsItems() =
        runTest {
            val fixture = fixture()
            val repository = fixture.repository()
            repository.lists.first { it is LoadState.Content }
            fixture.network.network.value = null

            val list = repository.list("l1").first { it is LoadState.Content }

            val data = assertIs<LoadState.Content<ListScreenData>>(list).data
            assertEquals(true, data.fromOfflineCopy)
            assertEquals(listOf("Milk"), data.shown.items.map { it.item.name })
        }

    @Test
    fun aListNeverSavedCantOpenOffline() =
        runTest {
            val fixture = fixture()
            fixture.network.network.value = null

            val list = fixture.repository().list("l2").first { it !is LoadState.Loading }

            assertIs<NeedsConnectionException>(assertIs<LoadState.Error>(list).cause)
        }

    @Test
    fun aTickShowsAtOnceAsWaiting() =
        runTest {
            val fixture = fixture()
            val repository = fixture.repository()

            repository.list("l1").test {
                // The list and the outbox load apart, so Loading may show once or not at all.
                val first = awaitItem()
                val loaded = if (first is LoadState.Loading) awaitItem() else first
                val milk =
                    assertIs<LoadState.Content<ListScreenData>>(loaded)
                        .data.shown.items
                        .single()

                repository.setBought("l1", milk.item, bought = true)

                val shown = assertIs<LoadState.Content<ListScreenData>>(awaitItem()).data.shown
                assertEquals(true, shown.items.single().waiting)
                assertEquals(
                    "m1",
                    shown.items
                        .single()
                        .item.boughtBy,
                )
                assertEquals(1, shown.list.boughtItemCount)
                cancelAndIgnoreRemainingEvents()
            }
        }

    @Test
    fun aTickThenAnUntickAndDeletingTheListAreTakenByTheServer() =
        runTest {
            val fixture = fixture()
            var boughtBy: String? = null
            var deleted = false
            fixture.signedIn.handler = { request ->
                val labelled = request.headers[HttpHeaders.ContentType] ?: request.body.contentType?.toString()
                when {
                    // As the server does: a request labelled JSON with no bytes is a bad request.
                    labelled != null && request.body.toByteArray().isEmpty() -> {
                        respondProblem(400, "/problems/bad-request")
                    }

                    "${request.method.value} ${request.url.encodedPath}" == "GET /api/v1/shopping-list/lists/l1" -> {
                        respondJson("""{"list":${listJson()},"items":[${itemJson(boughtBy = boughtBy)}]}""")
                    }

                    "${request.method.value} ${request.url.encodedPath}" == "PUT /api/v1/shopping-list/items/i1/bought" -> {
                        boughtBy = "m1"
                        respondJson(itemJson(boughtBy = boughtBy))
                    }

                    "${request.method.value} ${request.url.encodedPath}" == "DELETE /api/v1/shopping-list/items/i1/bought" -> {
                        boughtBy = null
                        respondJson(itemJson())
                    }

                    "${request.method.value} ${request.url.encodedPath}" == "DELETE /api/v1/shopping-list/lists/l1" -> {
                        deleted = true
                        respond("", HttpStatusCode.NoContent)
                    }

                    else -> {
                        respond("", HttpStatusCode.NotFound)
                    }
                }
            }
            val repository = fixture.repository()
            val milk =
                assertIs<LoadState.Content<ListScreenData>>(repository.list("l1").first { it is LoadState.Content })
                    .data.shown.items
                    .single()
                    .item

            repository.setBought("l1", milk, bought = true)
            assertEquals(SendOutcome.Sent, fixture.sender.pass())
            assertEquals("m1", boughtBy)
            repository.setBought("l1", milk.copy(boughtBy = "m1"), bought = false)
            assertEquals(SendOutcome.Sent, fixture.sender.pass())
            assertEquals(null, boughtBy)
            assertEquals(emptyList(), repository.droppedChanges.first())
            assertEquals(0, repository.waitingChangeCount.first())

            repository.deleteList("l1")
            assertEquals(true, deleted)
        }

    @Test
    fun anOnlineOnlyActionFailsOffline() =
        runTest {
            val fixture = fixture()
            fixture.network.network.value = null

            assertFailsWith<NeedsConnectionException> { fixture.repository().createList("Party", isPrivate = false) }
            assertEquals(emptyList(), fixture.signedIn.requests.filter { it.method == "POST" })
        }

    @Test
    fun theModulesViewPermissionHidesTheChanges() =
        runTest {
            // Each its own fixture: the modules' permissions are cached by the QueryCache.
            val viewer = fixture().repository(Permission.view).permissions.first { it.memberId != null }
            val editor = fixture().repository(Permission.edit).permissions.first { it.canEdit }

            assertEquals(false, viewer.mayCreateList)
            assertEquals(true, viewer.mayPin)
            assertEquals(true, editor.mayCreateList)
            assertEquals(true, editor.isParentOrAdmin)
        }

    @Test
    fun signingOutEmptiesThePhonesDatabase() =
        runTest {
            val fixture = fixture()
            val repository = fixture.repository()
            repository.lists.first { it is LoadState.Content }
            fixture.outbox.add("l1", NewItem("Bread"))

            AppDatabaseCleaner(fixture.database).clear()

            assertEquals(emptyList(), fixture.database.offlineCopyDao().lists())
            assertEquals(0, fixture.outbox.queuedChanges())
        }
}
