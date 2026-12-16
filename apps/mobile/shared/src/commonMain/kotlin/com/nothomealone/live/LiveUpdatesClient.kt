package com.nothomealone.live

import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionEnded
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.TokenProvider
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModulesOnBackStack
import com.nothomealone.platform.AppForeground
import com.nothomealone.platform.NetworkMonitor
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlin.random.Random

/**
 * The app's one live-updates socket (docs/mobile-app/decisions/0005): it keeps the QueryCache up to date by
 * invalidating what each event makes out of date, and never patches data from an event.
 *
 * It is open only while the member is signed in, the app is in the foreground and the phone is online. It
 * closes in the background, opens again at once on returning and on a network change, and after a drop
 * waits a [ReconnectBackoff]. On every open it subscribes to the event types of the screens on the back
 * stacks, resuming where it stopped so the server replays what it missed, and subscribes again whenever
 * they change. The close code 4401 ends the session on the phone, and it stays closed until the next
 * sign-in.
 *
 * The app's root starts it once with [run] (App.kt, beside its other effects).
 */
class LiveUpdatesClient(
    private val transport: LiveTransport,
    private val session: StateFlow<SessionState>,
    private val tokenProvider: TokenProvider,
    private val sessionEnded: SessionEnded,
    private val networkMonitor: NetworkMonitor,
    private val appForeground: AppForeground,
    private val modulesOnBackStack: ModulesOnBackStack,
    /** Every registered module's entry, read when first needed, as the modules register theirs in Koin. */
    moduleEntries: () -> List<ModuleEntry>,
    private val queryCache: QueryCache,
    /**
     * The member's own screens, such as Settings, read as [moduleEntries]. They hear only the platform's
     * events, which the socket subscribes to whatever is on the back stacks.
     */
    accountScreens: () -> List<InvalidatesOnLiveEvents> = { emptyList() },
    /** Where every event received goes too, for the stores that keep what an event says ([LiveEventStream]). */
    private val eventStream: LiveEventStream = LiveEventStream(),
    private val random: Random = Random.Default,
    /** The origin of [ServerAddress] the socket opens on; tests give an `http://` one, which opens `ws://`. */
    private val originOf: (ServerAddress) -> String = { it.origin },
) {
    private val entries by lazy(moduleEntries)
    private val moduleEvents by lazy { LiveProtocol.moduleEvents(entries) }
    private val screens by lazy(accountScreens)
    private val protocol by lazy { LiveProtocol(LiveProtocol.invalidations(entries + screens)) }

    // The subscriber and the receiver of one socket both use the protocol.
    private val protocolLock = Mutex()

    /** Keeps the socket open whenever it should be, until cancelled. */
    suspend fun run() {
        connectionTargets().collectLatest { target -> if (target != null) stayConnected(target.url) }
    }

    /** Where to connect while the socket should be open, null while it shouldn't; a new network is a new target. */
    private fun connectionTargets(): Flow<ConnectionTarget?> =
        combine(session, appForeground.inForeground, networkMonitor.network) { session, inForeground, network ->
            val server = (session as? SessionState.SignedIn)?.server
            if (server != null && inForeground && network != null) ConnectionTarget(liveUpdatesUrl(originOf(server)), network) else null
        }.distinctUntilChanged()

    private suspend fun stayConnected(url: String) {
        val backoff = ReconnectBackoff(random)
        while (true) {
            if (connectOnce(url, backoff) == SESSION_ENDED_CLOSE_CODE) {
                // Not cancelled half-way when the sign-out it causes closes this target.
                withContext(NonCancellable) { sessionEnded.sessionEnded() }
                return
            }
            delay(backoff.next())
        }
    }

    /** One socket, from opening to closing: its close code, null for a socket that closed without one or failed. */
    private suspend fun connectOnce(
        url: String,
        backoff: ReconnectBackoff,
    ): Short? {
        val token = tokenProvider.bearerToken() ?: return null
        return try {
            transport.connect(url, token) { socket -> listen(socket, backoff) }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            null
        }
    }

    private suspend fun listen(
        socket: LiveSocket,
        backoff: ReconnectBackoff,
    ) = coroutineScope {
        val subscriber =
            launch {
                subscribedEvents().collect { events ->
                    socket.send(protocolLock.withLock { protocol.subscribe(events) }.encode())
                }
            }
        socket.messages.collect { text ->
            val message = decodeServerMessage(text) ?: return@collect
            if (message is SubscribedMessage) backoff.reset()
            apply(protocolLock.withLock { protocol.receive(message) })
            if (message is EventMessage) eventStream.emit(message.event)
        }
        subscriber.cancel()
    }

    private fun subscribedEvents(): Flow<List<String>> =
        modulesOnBackStack.keys.map { LiveProtocol.eventTypes(moduleEvents, it) }.distinctUntilChanged()

    private fun apply(invalidation: Invalidation) {
        when (invalidation) {
            Invalidation.None -> Unit
            Invalidation.Everything -> queryCache.invalidateAll()
            is Invalidation.Keys -> invalidation.prefixes.forEach(queryCache::invalidate)
        }
    }

    private data class ConnectionTarget(
        val url: String,
        val network: String,
    )
}
