package com.nothomealone.data.api

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.api.models.RenameShoppingListRequest
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.cio.CIO
import io.ktor.server.engine.EmbeddedServer
import io.ktor.server.engine.embeddedServer
import io.ktor.server.request.httpMethod
import io.ktor.server.request.receiveText
import io.ktor.server.response.respond
import io.ktor.server.routing.delete
import io.ktor.server.routing.patch
import io.ktor.server.routing.put
import io.ktor.server.routing.routing
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals

// The generated API on OkHttp, as on the phone, against a real server on a free local port: what goes on the wire.
class BodilessRequestTest {
    private val received = mutableListOf<ReceivedRequest>()
    private val server = startServer()
    private val port =
        runBlocking {
            server.engine
                .resolvedConnectors()
                .first()
                .port
        }
    private val api =
        DefaultApi(
            "http://localhost:$port",
            apiHttpClient(OkHttp.create(), testAppInfo, tokenProvider = { "token-1" }, onUnauthorized = {}),
        )

    @AfterTest
    fun stop() {
        server.stop(gracePeriodMillis = 0, timeoutMillis = 0)
    }

    // The server refuses a request labelled JSON with no bytes: a tick, an untick or deleting a list was refused so.
    @Test
    fun aRequestWithNoBodyClaimsNoMediaTypeAndOneWithABodyClaimsJson() =
        runBlocking {
            api.tickShoppingItem(ITEM_ID, idempotencyKey = CHANGE_ID)
            api.untickShoppingItem(ITEM_ID, idempotencyKey = CHANGE_ID)
            api.deleteShoppingList(LIST_ID)
            api.renameShoppingList(LIST_ID, RenameShoppingListRequest("Party"))

            assertEquals(
                listOf(
                    ReceivedRequest("PUT", contentType = null, body = ""),
                    ReceivedRequest("DELETE", contentType = null, body = ""),
                    ReceivedRequest("DELETE", contentType = null, body = ""),
                    ReceivedRequest("PATCH", contentType = "application/json", body = """{"name":"Party"}"""),
                ),
                received,
            )
        }

    private fun startServer(): EmbeddedServer<*, *> =
        embeddedServer(CIO, port = 0) {
            routing {
                put("/api/v1/shopping-list/items/{itemId}/bought") { record(call) }
                delete("/api/v1/shopping-list/items/{itemId}/bought") { record(call) }
                delete("/api/v1/shopping-list/lists/{listId}") { record(call) }
                patch("/api/v1/shopping-list/lists/{listId}") { record(call) }
            }
        }.start(wait = false)

    private suspend fun record(call: ApplicationCall) {
        val body = call.receiveText()
        received +=
            ReceivedRequest(
                method = call.request.httpMethod.value,
                contentType = call.request.headers[HttpHeaders.ContentType]?.substringBefore(';'),
                // Compact, however the client spaced it.
                body = if (body.isEmpty()) body else Json.parseToJsonElement(body).toString(),
            )
        call.respond(HttpStatusCode.NoContent)
    }

    private data class ReceivedRequest(
        val method: String,
        val contentType: String?,
        val body: String,
    )

    private companion object {
        const val ITEM_ID = "0b6f1f6e-8a4f-4f0e-9d39-0c6d3c0f9a11"
        const val LIST_ID = "1c7a2a7f-9b5a-4a1f-8e4a-1d7e4d1fab22"
        const val CHANGE_ID = "2d8b3b80-ac6b-4b20-9f5b-2e8f5e20bc33"
    }
}
