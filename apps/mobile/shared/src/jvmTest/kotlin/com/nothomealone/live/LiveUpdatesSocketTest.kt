package com.nothomealone.live

import com.nothomealone.auth.Family
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.api.apiHttpClient
import com.nothomealone.data.api.testAppInfo
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulesOnBackStack
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.http.HttpHeaders
import io.ktor.server.application.install
import io.ktor.server.cio.CIO
import io.ktor.server.engine.EmbeddedServer
import io.ktor.server.engine.embeddedServer
import io.ktor.server.request.uri
import io.ktor.server.routing.routing
import io.ktor.server.websocket.DefaultWebSocketServerSession
import io.ktor.server.websocket.WebSockets
import io.ktor.server.websocket.webSocket
import io.ktor.websocket.CloseReason
import io.ktor.websocket.Frame
import io.ktor.websocket.close
import io.ktor.websocket.readText
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.time.Duration.Companion.seconds

// The client on OkHttp, as on the phone, against a real WebSocket server on a free local port.
class LiveUpdatesSocketTest {
    private val connections = Channel<ServerConnection>(Channel.UNLIMITED)
    private val server = startServer()
    private val port =
        runBlocking {
            server.engine
                .resolvedConnectors()
                .first()
                .port
        }
    private val scope = CoroutineScope(Dispatchers.Default)
    private val queryCache = QueryCache()
    private val sessionEnded = RecordingSessionEnded()
    private val onBackStack = ModulesOnBackStack().apply { update(setOf(ModuleKeys.SHOPPING_LIST)) }
    private val eventStream = LiveEventStream()

    @AfterTest
    fun stop() {
        scope.cancel()
        server.stop(gracePeriodMillis = 0, timeoutMillis = 0)
    }

    @Test
    fun theUpgradeCarriesTheTokenInOneHeaderAndNotInTheUrl() =
        runSocketTest {
            startClient()

            val connection = connections.receive()
            assertEquals(listOf("Bearer token-1"), connection.authorization)
            assertEquals(EVENTS_PATH, connection.uri)
            assertEquals(SubscribeMessage(LiveProtocol.platformEvents + ITEM_TICKED), connection.receiveSubscribe())
        }

    @Test
    fun aDroppedSocketResumesAndTheReplayedEventsInvalidateTheirQueries() =
        runSocketTest {
            val loads = MutableStateFlow(0)
            scope.launch { queryCache.observe("$LISTS_QUERY/l1") { loads.value += 1 }.collect {} }
            loads.first { it == 1 }
            startClient()

            val first = connections.receive()
            first.receiveSubscribe()
            first.send("""{"type":"subscribed","streamId":"$STREAM","sequence":10,"events":[],"catchUp":"none"}""")
            first.send(event(sequence = 11))
            loads.first { it == 2 }
            first.drop()

            val second = connections.receive()
            assertEquals(Resume(STREAM, 11), second.receiveSubscribe().resume)
            second.send("""{"type":"subscribed","streamId":"$STREAM","sequence":13,"events":[],"catchUp":"replayed"}""")
            second.send(event(sequence = 12))
            loads.first { it == 3 }
        }

    @Test
    fun aReceivedEventGoesToTheEventStream() =
        runSocketTest {
            // Undispatched, so it listens before the client starts: the stream replays nothing.
            val received = scope.async(start = CoroutineStart.UNDISPATCHED) { eventStream.events.first() }
            startClient()

            val connection = connections.receive()
            connection.receiveSubscribe()
            connection.send("""{"type":"subscribed","streamId":"$STREAM","sequence":10,"events":[],"catchUp":"none"}""")
            connection.send(event(sequence = 11))
            assertEquals(ITEM_TICKED, received.await().type)
        }

    @Test
    fun aSessionEndedCloseEndsTheSessionWithNoReconnect() =
        runSocketTest {
            startClient()

            val connection = connections.receive()
            connection.receiveSubscribe()
            connection.session.close(CloseReason(SESSION_ENDED_CLOSE_CODE, "Session ended"))

            while (sessionEnded.calls == 0) delay(10)
            // Longer than the longest first wait, so a reconnect would have come.
            delay(2.5.seconds)
            assertNull(connections.tryReceive().getOrNull())
            assertEquals(1, sessionEnded.calls)
        }

    private fun runSocketTest(block: suspend () -> Unit) = runBlocking { withTimeout(20.seconds) { block() } }

    private fun startClient() {
        val server = checkNotNull(ServerAddress.fromSaved("localhost:$port"))
        val httpClient = apiHttpClient(OkHttp.create(), testAppInfo, tokenProvider = { "token-1" }, onUnauthorized = {})
        val client =
            LiveUpdatesClient(
                transport = KtorLiveTransport(httpClient),
                session = MutableStateFlow(SessionState.SignedIn(server, SignedInMember("m1", "Anna Nowak", false), Family(null))),
                tokenProvider = { "token-1" },
                sessionEnded = sessionEnded,
                networkMonitor = FakeNetworkMonitor(),
                appForeground = FakeAppForeground(),
                modulesOnBackStack = onBackStack,
                moduleEntries = { listOf(ShoppingListEntry) },
                queryCache = queryCache,
                eventStream = eventStream,
                // The shortest waits, so a reconnect comes after 1 s.
                random = LowestRandom,
                originOf = { "http://${it.host}" },
            )
        scope.launch { client.run() }
    }

    private fun startServer(): EmbeddedServer<*, *> =
        embeddedServer(CIO, port = 0, host = "127.0.0.1") {
            install(WebSockets)
            routing {
                webSocket(EVENTS_PATH) {
                    val connection = ServerConnection(this)
                    connections.send(connection)
                    for (frame in incoming) if (frame is Frame.Text) connection.received.send(frame.readText())
                }
            }
        }.start(wait = false)

    private fun event(sequence: Long) =
        """{"type":"event","event":{"type":"$ITEM_TICKED","occurredAt":"2026-12-16T08:00:00Z","sequence":$sequence,"listId":"l1"}}"""

    private class ServerConnection(
        val session: DefaultWebSocketServerSession,
    ) {
        val authorization: List<String>? =
            session.call.request.headers
                .getAll(HttpHeaders.Authorization)
        val uri: String = session.call.request.uri
        val received = Channel<String>(Channel.UNLIMITED)

        suspend fun receiveSubscribe(): SubscribeMessage =
            liveJson.decodeFromString(ClientMessage.serializer(), received.receive()) as SubscribeMessage

        suspend fun send(text: String) = session.send(Frame.Text(text))

        /** Goes away as a restarting proxy would, with no session ended. */
        suspend fun drop() = session.close(CloseReason(CloseReason.Codes.GOING_AWAY, "Going away"))
    }

    private companion object {
        const val STREAM = "6f1c1d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f"
    }
}
