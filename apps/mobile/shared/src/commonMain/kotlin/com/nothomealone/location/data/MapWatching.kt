package com.nothomealone.location.data

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch

/**
 * Sends which members the open map shows (docs/location/api.md#watching), one request after another, so an
 * older list never lands after a newer one. It runs in [scope], the app's, so the empty list a closing map sends
 * still goes once the map's screen is gone.
 */
class MapWatching(
    private val repository: LocationRepository,
    scope: CoroutineScope,
) {
    private val requests = Channel<List<String>>(Channel.UNLIMITED)

    init {
        scope.launch { for (memberIds in requests) sendQuietly(memberIds) }
    }

    /** Asks the server to watch [memberIds] now; an empty list stops watching. */
    fun send(memberIds: List<String>) {
        requests.trySend(memberIds)
    }

    // Best effort: one that fails only lets the phones fall back to their slower rhythm for a while.
    private suspend fun sendQuietly(memberIds: List<String>) {
        try {
            repository.setWatching(memberIds)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
        }
    }
}
