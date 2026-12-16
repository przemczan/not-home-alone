package com.nothomealone.live

import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulesOnBackStack
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.math.roundToLong
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.minutes
import kotlin.time.DurationUnit

@OptIn(ExperimentalCoroutinesApi::class)
class LiveUpdatesClientTest {
    private val signedIn = SessionState.SignedIn(testServer, SignedInMember("m1", "Anna Nowak", isAdmin = false), Family("Nowakowie"))
    private val session = MutableStateFlow<SessionState>(signedIn)
    private val network = FakeNetworkMonitor()
    private val foreground = FakeAppForeground()
    private val onBackStack = ModulesOnBackStack()
    private val sessionEnded = RecordingSessionEnded()

    private fun TestScope.startClient(): FakeLiveTransport {
        val transport = FakeLiveTransport(now = { testScheduler.currentTime })
        val client =
            LiveUpdatesClient(
                transport = transport,
                session = session,
                tokenProvider = { "token-1" },
                sessionEnded = sessionEnded,
                networkMonitor = network,
                appForeground = foreground,
                modulesOnBackStack = onBackStack,
                moduleEntries = { listOf(ShoppingListEntry) },
                queryCache = QueryCache(),
                random = LowestRandom,
            )
        backgroundScope.launch { client.run() }
        runCurrent()
        return transport
    }

    @Test
    fun opensOneSocketWithTheTokenInTheHeaderAndSubscribes() =
        runTest {
            val transport = startClient()

            val socket = transport.sockets.single()
            assertEquals("wss://home.nowak.family/api/v1/events", socket.url)
            assertEquals("token-1", socket.token)
            assertEquals(SubscribeMessage(LiveProtocol.platformEvents), socket.subscribes().single())
        }

    @Test
    fun staysClosedWhileSignedOut() =
        runTest {
            session.value = SessionState.SignedOut(testServer)
            val transport = startClient()

            advanceTimeBy(5.minutes)
            assertTrue(transport.sockets.isEmpty())

            session.value = signedIn
            runCurrent()
            assertEquals(1, transport.sockets.size)
        }

    @Test
    fun waitsLongerAfterEachFailureUpToAMinute() =
        runTest {
            val transport = startClient()
            transport.refuse = true
            transport.sockets.single().serverCloses(null)

            advanceTimeBy(10.minutes)

            // The lowest random part: half of each step, 1 s doubling up to 30 s.
            val waits = transport.attempts.zipWithNext { earlier, later -> later - earlier }
            assertEquals(listOf(1_000L, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000), waits.take(7))
        }

    @Test
    fun aSubscriptionStartsTheWaitsAgain() =
        runTest {
            val transport = startClient()
            transport.sockets.last().serverCloses(null)
            advanceTimeBy(1_001)
            transport.sockets.last().serverCloses(null)
            advanceTimeBy(2_001)
            assertEquals(3, transport.sockets.size)

            transport.sockets.last().serverSends(SUBSCRIBED)
            transport.sockets.last().serverCloses(null)
            advanceTimeBy(1_001)

            assertEquals(4, transport.sockets.size)
        }

    @Test
    fun closesInTheBackgroundAndResumesOnReturning() =
        runTest {
            val transport = startClient()
            val first = transport.sockets.single()
            first.serverSends(SUBSCRIBED)
            first.serverSends("""{"type":"event","event":{"type":"$ITEM_TICKED","occurredAt":"2026-12-16T08:00:00Z","sequence":11}}""")
            runCurrent()

            foreground.inForeground.value = false
            runCurrent()
            assertFalse(first.open)
            advanceTimeBy(5.minutes)
            assertEquals(1, transport.sockets.size)

            foreground.inForeground.value = true
            runCurrent()
            val second = transport.sockets.last()
            assertTrue(second.open)
            assertEquals(Resume(STREAM, 11), second.subscribes().single().resume)
        }

    @Test
    fun reconnectsAtOnceOnANewNetworkAndClosesOffline() =
        runTest {
            val transport = startClient()

            network.network.value = "cellular-1"
            runCurrent()
            assertFalse(transport.sockets.first().open)
            assertTrue(transport.sockets.last().open)
            assertEquals(2, transport.sockets.size)

            network.network.value = null
            runCurrent()
            assertFalse(transport.sockets.last().open)
            advanceTimeBy(5.minutes)
            assertEquals(2, transport.sockets.size)
        }

    @Test
    fun subscribesAgainWhenTheScreensOnTheBackStacksChange() =
        runTest {
            val transport = startClient()
            val socket = transport.sockets.single()
            socket.serverSends(SUBSCRIBED)
            runCurrent()

            onBackStack.update(setOf(ModuleKeys.SHOPPING_LIST))
            runCurrent()

            val again = socket.subscribes().last()
            assertEquals(LiveProtocol.platformEvents + ITEM_TICKED, again.events)
            assertEquals(Resume(STREAM, 10), again.resume)
        }

    @Test
    fun aSessionEndedCloseEndsTheSessionAndDoesntReconnect() =
        runTest {
            val transport = startClient()

            transport.sockets.single().serverCloses(SESSION_ENDED_CLOSE_CODE)
            advanceTimeBy(5.minutes)

            assertEquals(1, sessionEnded.calls)
            assertEquals(1, transport.sockets.size)
        }

    @Test
    fun theWaitsStayWithinTheirJitter() {
        val backoff = ReconnectBackoff(Random(42))
        val steps = listOf(2, 4, 8, 16, 32, 60, 60, 60).map { it * 1_000L }

        for (step in steps) {
            val wait = backoff.next().inWholeMilliseconds
            assertTrue(wait in step / 2..step, "$wait ms is outside ${step / 2}..$step ms")
        }
    }

    @Test
    fun theHighestJitterNearlyDoublesTheWait() {
        val backoff = ReconnectBackoff(HighestRandom)

        assertEquals(listOf(2L, 4, 8, 16, 32, 60), List(6) { backoff.next().toDouble(DurationUnit.SECONDS).roundToLong() })
    }

    private fun FakeSocket.subscribes(): List<SubscribeMessage> =
        sent.map { text -> liveJson.decodeFromString(ClientMessage.serializer(), text) as SubscribeMessage }

    private companion object {
        const val STREAM = "6f1c1d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f"
        const val SUBSCRIBED = """{"type":"subscribed","streamId":"$STREAM","sequence":10,"events":[],"catchUp":"none"}"""
    }
}

/** A socket that opens at once, or fails to while [refuse] is set, recording when each was tried. */
private class FakeLiveTransport(
    private val now: () -> Long,
) : LiveTransport {
    val sockets = mutableListOf<FakeSocket>()
    val attempts = mutableListOf<Long>()
    var refuse = false

    override suspend fun connect(
        url: String,
        token: String,
        session: suspend (LiveSocket) -> Unit,
    ): Short? {
        attempts += now()
        check(!refuse) { "Connection refused" }
        val socket = FakeSocket(url, token)
        sockets += socket
        try {
            session(socket)
            return socket.closeCode
        } finally {
            socket.open = false
        }
    }
}

private class FakeSocket(
    val url: String,
    val token: String,
) : LiveSocket {
    val sent = mutableListOf<String>()
    var open = true
    var closeCode: Short? = null
    private val incoming = Channel<String>(Channel.UNLIMITED)

    override val messages = incoming.receiveAsFlow()

    override suspend fun send(text: String) {
        sent += text
    }

    fun serverSends(text: String) {
        incoming.trySend(text)
    }

    /** The server closes the socket with [code], or it drops with none. */
    fun serverCloses(code: Short?) {
        closeCode = code
        incoming.close()
    }
}

private object HighestRandom : Random() {
    override fun nextBits(bitCount: Int): Int = -1 ushr (32 - bitCount)
}
