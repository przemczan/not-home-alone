package com.nothomealone.shoppinglist

import androidx.room3.Room
import com.nothomealone.api.models.ListModules200ResponseModulesInner
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.data.local.AppDatabase
import com.nothomealone.data.local.AppDatabaseConstructor
import com.nothomealone.data.local.buildAppDatabase
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.profile.SignedInFixture
import com.nothomealone.shoppinglist.data.ApiShoppingRepository
import com.nothomealone.shoppinglist.data.Outbox
import com.nothomealone.shoppinglist.data.OutboxSender
import com.nothomealone.states.OfflineState
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.client.request.HttpResponseData
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.CoroutineScope
import java.nio.file.Path
import kotlin.time.Clock
import kotlin.time.Instant

/** A clock the tests set. */
class TestClock(
    var now: Instant = Instant.parse("2026-12-16T10:00:00Z"),
) : Clock {
    override fun now(): Instant = now
}

/**
 * The shopping list's data layer as the app wires it, signed in as Anna (`m1`) against a mock server, on an
 * in-memory database, online until [network] says otherwise.
 */
class ShoppingFixture(
    scope: CoroutineScope,
    directory: Path,
) {
    val signedIn = SignedInFixture(scope, directory)
    val database: AppDatabase = buildAppDatabase(Room.inMemoryDatabaseBuilder<AppDatabase> { AppDatabaseConstructor.initialize() })
    val network = JvmNetworkMonitor()
    val clock = TestClock()
    val queryCache = QueryCache()
    val outbox = Outbox(database.outboxDao(), signedIn.auth.session, clock)
    val sender =
        OutboxSender(
            outbox = outbox,
            outboxDao = database.outboxDao(),
            signedInApi = SignedInApi(signedIn.client, signedIn.auth.session),
            httpClient = signedIn.client,
            session = signedIn.auth.session,
            networkMonitor = network,
            queryCache = queryCache,
            clock = clock,
        )

    fun repository(permission: ListModules200ResponseModulesInner.Permission = ListModules200ResponseModulesInner.Permission.edit) =
        ApiShoppingRepository(
            queryCache = queryCache,
            signedInApi = SignedInApi(signedIn.client, signedIn.auth.session),
            offlineCopy = database.offlineCopyDao(),
            outbox = outbox,
            sender = sender,
            offlineState = OfflineState(network, clock),
            enabledModules =
                EnabledModules(queryCache, { emptyList() }) {
                    listOf(
                        ListModules200ResponseModulesInner(
                            key = ModuleKeys.SHOPPING_LIST,
                            on = true,
                            requires = emptyList(),
                            permission = permission,
                        ),
                    )
                },
            session = signedIn.auth.session,
            clock = clock,
        )

    fun close() = database.close()
}

/** A list as the server answers it. */
fun listJson(
    id: String = "l1",
    name: String = "Weekly shop",
    pinned: Boolean = false,
    open: Int = 1,
    bought: Int = 0,
) = """{"id":"$id","name":"$name","ownerId":"m1","createdAt":"2026-12-01T10:00:00Z","openItemCount":$open,
       |"boughtItemCount":$bought,"private":false,"archivedAt":null,"pinned":$pinned}
    """.trimMargin()

/** An item as the server answers it, not bought unless [boughtBy] says who bought it, with [more] fields at its end. */
fun itemJson(
    id: String = "i1",
    name: String = "Milk",
    boughtBy: String? = null,
    note: String? = null,
    more: String = "",
) = """{"id":"$id","name":"$name","quantity":1,"unit":null,"category":"dairy","note":${note?.let { "\"$it\"" }},
       |"addedBy":"m2","addedAt":"2026-12-10T10:00:00Z","boughtBy":${boughtBy?.let { "\"$it\"" }},
       |"boughtAt":${boughtBy?.let { "\"2026-12-11T10:00:00Z\"" }}$more}
    """.trimMargin()

fun MockRequestHandleScope.respondJson(
    json: String,
    status: HttpStatusCode = HttpStatusCode.OK,
): HttpResponseData = respond(json, status, headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()))

/** The server's problem answer of [type] with [status]. */
fun MockRequestHandleScope.respondProblem(
    status: Int,
    type: String,
): HttpResponseData =
    respond(
        """{"type":"$type","title":"Problem","status":$status}""",
        HttpStatusCode.fromValue(status),
        headersOf(HttpHeaders.ContentType, "application/problem+json"),
    )
