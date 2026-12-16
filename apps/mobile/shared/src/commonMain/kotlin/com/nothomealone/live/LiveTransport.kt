package com.nothomealone.live

import io.ktor.client.HttpClient
import io.ktor.client.plugins.websocket.DefaultClientWebSocketSession
import io.ktor.client.plugins.websocket.webSocket
import io.ktor.http.HttpHeaders
import io.ktor.websocket.Frame
import io.ktor.websocket.readText
import kotlinx.coroutines.channels.consumeEach
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow

/** The socket under [LiveUpdatesClient], apart from it so its reconnection logic is tested with a fake. */
fun interface LiveTransport {
    /**
     * Opens a socket to [url] with `Authorization: Bearer` [token] on the upgrade, runs [session] while it is
     * open, and answers the close code it ended with, null for none. A socket that fails to open throws;
     * cancelling closes it.
     */
    suspend fun connect(
        url: String,
        token: String,
        session: suspend (LiveSocket) -> Unit,
    ): Short?
}

/** An open socket's text messages. */
interface LiveSocket {
    /** The text messages received, until the socket closes. */
    val messages: Flow<String>

    suspend fun send(text: String)
}

/**
 * The socket on the app's HTTP client, through Ktor's WebSockets plugin (docs/mobile-app/decisions/0005).
 * The token goes in the upgrade's header, never in the URL (architecture 0007). BearerAuth sets the same
 * header on every request it sends; both set rather than add it, so exactly one goes out.
 */
class KtorLiveTransport(
    private val client: HttpClient,
) : LiveTransport {
    override suspend fun connect(
        url: String,
        token: String,
        session: suspend (LiveSocket) -> Unit,
    ): Short? {
        var closeCode: Short? = null
        client.webSocket(urlString = url, request = { headers[HttpHeaders.Authorization] = "Bearer $token" }) {
            session(KtorLiveSocket(this))
            closeCode = closeReason.await()?.code
        }
        return closeCode
    }
}

private class KtorLiveSocket(
    private val session: DefaultClientWebSocketSession,
) : LiveSocket {
    override val messages: Flow<String> =
        flow {
            session.incoming.consumeEach { frame -> if (frame is Frame.Text) emit(frame.readText()) }
        }

    override suspend fun send(text: String) {
        session.send(Frame.Text(text))
    }
}

/** The socket's address on the server at [origin]: `wss:` under `https:`, `ws:` under `http:` (tests only). */
fun liveUpdatesUrl(origin: String): String =
    when {
        origin.startsWith("https://") -> "wss://" + origin.removePrefix("https://")
        origin.startsWith("http://") -> "ws://" + origin.removePrefix("http://")
        else -> throw IllegalArgumentException("Not an http(s) origin: $origin")
    } + EVENTS_PATH
