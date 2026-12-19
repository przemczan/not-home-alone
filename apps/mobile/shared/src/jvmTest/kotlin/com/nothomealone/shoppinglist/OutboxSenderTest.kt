package com.nothomealone.shoppinglist

import app.cash.turbine.test
import com.nothomealone.auth.QueuedChangesCounter
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.DroppedChange
import com.nothomealone.shoppinglist.data.FieldChange
import com.nothomealone.shoppinglist.data.ItemChanges
import com.nothomealone.shoppinglist.data.NeedsConnectionException
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.data.OverlayState
import com.nothomealone.shoppinglist.data.SendOutcome
import com.nothomealone.shoppinglist.data.ShoppingItem
import com.nothomealone.shoppinglist.data.Verdict
import com.nothomealone.shoppinglist.data.verdictOn
import io.ktor.http.Headers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.IOException
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.time.Duration.Companion.days
import kotlin.time.Instant

class OutboxSenderTest {
    private val directory = Files.createTempDirectory("outbox-sender-test")
    private val fixtures = mutableListOf<ShoppingFixture>()

    @AfterTest
    fun cleanUp() {
        fixtures.forEach { it.close() }
        directory.toFile().deleteRecursively()
    }

    private suspend fun TestScope.fixture(): ShoppingFixture {
        val fixture = ShoppingFixture(backgroundScope, directory).also { fixtures += it }
        fixture.signedIn.handler = { respondJson(itemJson()) }
        fixture.signedIn.signIn()
        return fixture
    }

    private val milk =
        ShoppingItem(
            id = "i1",
            name = "Milk",
            quantity = 1.0,
            unit = null,
            category = Category.Dairy,
            note = "Oat",
            addedBy = "m2",
            addedAt = Instant.parse("2026-12-10T10:00:00Z"),
            boughtBy = null,
            boughtAt = null,
        )

    private val ShoppingFixture.shoppingRequests
        get() = signedIn.requests.filter { it.path.startsWith("/api/v1/shopping-list") }

    @Test
    fun sendsTheChangesInOrderWithTheirIdempotencyKeys() =
        runTest {
            val fixture = fixture()
            val outbox = fixture.outbox
            val addedId = outbox.add("l1", NewItem("Bread", category = Category.Bakery))
            outbox.setBought("l1", milk, bought = true)
            outbox.edit("l1", milk, ItemChanges(note = FieldChange.Set(null)))
            outbox.setBought("l1", milk, bought = false)
            val changeIds = outbox.entries().map { it.changeId }

            fixture.sender.sent.test {
                assertEquals(SendOutcome.Sent, fixture.sender.pass())
                assertEquals(4, awaitItem())
            }

            val requests = fixture.shoppingRequests
            assertEquals(
                listOf(
                    "POST /api/v1/shopping-list/lists/l1/items",
                    "PUT /api/v1/shopping-list/items/i1/bought",
                    "PATCH /api/v1/shopping-list/items/i1",
                    "DELETE /api/v1/shopping-list/items/i1/bought",
                ),
                requests.map { "${it.method} ${it.path}" },
            )
            // An add carries its id in the body, the change's own; the others send theirs as the key.
            val addBody = Json.parseToJsonElement(requests[0].body).jsonObject
            assertEquals(addedId, addBody.getValue("id").jsonPrimitive.content)
            assertEquals(changeIds[0], addedId)
            assertEquals("bakery", addBody.getValue("category").jsonPrimitive.content)
            assertEquals(changeIds.drop(1), requests.drop(1).map { it.headers["idempotency-key"] })
            // A cleared note goes as an explicit null.
            assertEquals(Json.parseToJsonElement("""{"note":null}"""), Json.parseToJsonElement(requests[2].body))
            assertEquals(emptyList(), outbox.entries())
        }

    @Test
    fun aTickPutInOnlineShowsAsSavingUntilSent() =
        runTest {
            val fixture = fixture()
            fixture.outbox.setBought("l1", milk, bought = true, online = true)

            assertEquals(
                listOf(OverlayState.Saving),
                fixture.outbox.shown
                    .first()
                    .map { it.state },
            )
            assertEquals(SendOutcome.Sent, fixture.sender.pass())

            // No list is shown, so none waits to load again: the tick comes off at once.
            assertEquals(emptyList(), fixture.outbox.shown.first())
        }

    @Test
    fun aTickThatCantBeSentShowsAsWaitingRatherThanSaving() =
        runTest {
            val fixture = fixture()
            fixture.signedIn.handler = { respondProblem(503, "about:blank") }
            fixture.outbox.setBought("l1", milk, bought = true, online = true)

            assertEquals(SendOutcome.Unreachable, fixture.sender.pass())

            assertEquals(
                listOf(OverlayState.Waiting),
                fixture.outbox.shown
                    .first()
                    .map { it.state },
            )
        }

    @Test
    fun aChangeSentBeforeAFailureShowsAsSentUntilAPassLoadsTheListsAgain() =
        runTest {
            val fixture = fixture()
            fixture.signedIn.handler = { request ->
                if (request.method.value == "DELETE") respondProblem(503, "about:blank") else respondJson(itemJson(boughtBy = "m1"))
            }
            fixture.outbox.setBought("l1", milk, bought = true, online = true)
            fixture.outbox.setBought("l1", milk.copy(id = "i2", boughtBy = "m2"), bought = false, online = true)

            assertEquals(SendOutcome.Unreachable, fixture.sender.pass())

            assertEquals(
                listOf(OverlayState.Sent, OverlayState.Waiting),
                fixture.outbox.shown
                    .first()
                    .map { it.state },
            )
            fixture.signedIn.handler = { respondJson(itemJson()) }
            assertEquals(SendOutcome.Sent, fixture.sender.pass())
            assertEquals(emptyList(), fixture.outbox.shown.first())
        }

    @Test
    fun onlyChangesThatWaitedForAConnectionAreAnnouncedAsSent() =
        runTest {
            val fixture = fixture()
            val sender = fixture.sender
            assertEquals(SendOutcome.Sent, sender.pass())

            sender.sent.test {
                // Online, a change goes at once with no "Back online" snackbar.
                fixture.outbox.setBought("l1", milk, bought = true)
                assertEquals(SendOutcome.Sent, sender.pass())
                expectNoEvents()

                fixture.network.network.value = null
                fixture.outbox.setBought("l1", milk, bought = false)
                assertEquals(SendOutcome.Unreachable, sender.pass())
                fixture.network.network.value = "wifi"

                assertEquals(SendOutcome.Sent, sender.pass())
                assertEquals(1, awaitItem())
            }
        }

    @Test
    fun onceAnAddIsDroppedItsLaterChangesAreDroppedUnsent() =
        runTest {
            val fixture = fixture()
            fixture.signedIn.handler = { request ->
                if (request.method.value == "POST") respondProblem(409, "/problems/list-archived") else respondJson(itemJson())
            }
            val outbox = fixture.outbox
            val breadId = outbox.add("l1", NewItem("Bread"))
            val bread = milk.copy(id = breadId, name = "Bread")
            outbox.setBought("l1", bread, bought = true)
            outbox.setBought("l1", milk, bought = true)

            assertEquals(SendOutcome.Sent, fixture.sender.pass())

            assertEquals(
                listOf("POST /api/v1/shopping-list/lists/l1/items", "PUT /api/v1/shopping-list/items/i1/bought"),
                fixture.shoppingRequests.map { "${it.method} ${it.path}" },
            )
            assertEquals(listOf("Bread", "Bread"), outbox.dropped.first().map(DroppedChange::itemName))
            assertEquals(emptyList(), outbox.entries())
        }

    @Test
    fun aChangeRefusedForTheSessionOrTheModuleIsKept() =
        runTest {
            val fixture = fixture()
            fixture.signedIn.handler = { respondProblem(403, "/problems/module-switched-off") }
            fixture.outbox.setBought("l1", milk, bought = true)
            fixture.outbox.setBought("l1", milk, bought = false)

            assertEquals(SendOutcome.Held, fixture.sender.pass())

            assertEquals(1, fixture.shoppingRequests.size)
            assertEquals(2, fixture.outbox.entries().size)
            assertEquals(emptyList(), fixture.outbox.dropped.first())
        }

    @Test
    fun aFailingServerKeepsTheChangeForARetry() =
        runTest {
            val fixture = fixture()
            fixture.signedIn.handler = { respondProblem(503, "about:blank") }
            fixture.outbox.setBought("l1", milk, bought = true)

            assertEquals(SendOutcome.Unreachable, fixture.sender.pass())

            assertEquals(1, fixture.outbox.entries().size)
        }

    @Test
    fun aChangeOlderThanTheServerRemembersIsDroppedUnsent() =
        runTest {
            val fixture = fixture()
            fixture.outbox.setBought("l1", milk, bought = true)
            fixture.clock.now += 31.days

            assertEquals(SendOutcome.Sent, fixture.sender.pass())

            assertEquals(emptyList(), fixture.shoppingRequests)
            assertEquals(
                listOf("Milk"),
                fixture.outbox.dropped
                    .first()
                    .map(DroppedChange::itemName),
            )
            fixture.outbox.dismissDropped()
            assertEquals(emptyList(), fixture.outbox.dropped.first())
        }

    @Test
    fun anOnlineOnlyActionFailsOfflineRatherThanWait() =
        runTest {
            val fixture = fixture()
            fixture.network.network.value = null

            assertFailsWith<NeedsConnectionException> { fixture.sender.whenOutboxEmpty { "deleted" } }
        }

    @Test
    fun anOnlineOnlyActionGoesOnceTheOutboxIsSent() =
        runTest {
            val fixture = fixture()
            fixture.outbox.setBought("l1", milk, bought = true)

            val result = fixture.sender.whenOutboxEmpty { fixture.outbox.entries().size }

            assertEquals(0, result)
        }

    @Test
    fun theOutboxCountsAsQueuedChangesForSigningOut() =
        runTest {
            val fixture = fixture()
            val counter: QueuedChangesCounter = fixture.outbox
            fixture.signedIn.counters += counter
            fixture.outbox.setBought("l1", milk, bought = true)
            fixture.outbox.edit("l1", milk, ItemChanges(name = FieldChange.Set("Oat milk")))

            assertEquals(2, counter.queuedChanges())
            assertEquals(2, fixture.outbox.count.first())
            assertEquals(2, fixture.signedIn.auth.queuedChanges())
        }

    @Test
    fun theVerdictHoldsRetriesOrDrops() {
        fun problem(
            status: Int,
            type: String = "about:blank",
        ) = ApiProblemException(ApiProblem(type = type, title = "", status = status), Headers.Empty)

        assertEquals(Verdict.Hold, verdictOn(problem(401)))
        assertEquals(Verdict.Hold, verdictOn(problem(403, "/problems/password-change-required")))
        assertEquals(Verdict.Retry, verdictOn(problem(500)))
        assertEquals(Verdict.Retry, verdictOn(problem(408)))
        assertEquals(Verdict.Retry, verdictOn(problem(429)))
        assertEquals(Verdict.Retry, verdictOn(IOException("No answer")))
        assertEquals(Verdict.Drop, verdictOn(problem(404, "/problems/not-found")))
        assertEquals(Verdict.Drop, verdictOn(problem(422, "/problems/validation-failed")))
    }
}
