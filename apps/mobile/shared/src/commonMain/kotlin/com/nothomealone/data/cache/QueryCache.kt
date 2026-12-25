package com.nothomealone.data.cache

import com.nothomealone.auth.SignOutCleaner
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.channelFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.flow.updateAndGet
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlin.time.Clock

/**
 * The last loaded data of every screen, in memory, by key (docs/mobile-app/decisions/0006). Keys are paths
 * of segments, such as `notifications/list`; a prefix names a key and every key under it.
 *
 * The app never patches cached data: a live event invalidates the keys mapped to it, and the screens
 * showing them load again (docs/mobile-app/decisions/0005). A key nobody shows is loaded again when it is
 * next shown. Only a change the server answers with the whole new data [put]s it in place. Signing out
 * drops everything.
 */
class QueryCache(
    private val clock: Clock = Clock.System,
) : SignOutCleaner {
    private val entries = MutableStateFlow<Map<String, Entry>>(emptyMap())

    /**
     * The state of [key], loaded with [fetch] when nothing is cached or it was invalidated, and again on
     * every invalidation while collected. An error keeps the cached content, marked stale.
     */
    fun <T> observe(
        key: String,
        fetch: suspend () -> T,
    ): Flow<LoadState<T>> =
        channelFlow {
            val entry = entryFor(key)
            // A screen opened again after an error tries again rather than showing the old error.
            if (entry.state.value is LoadState.Error) entry.bump()
            launch {
                entry.state.collect { state ->
                    @Suppress("UNCHECKED_CAST")
                    send(state as LoadState<T>)
                }
            }
            entry.version.collectLatest { version -> entry.load(version, fetch) }
        }

    /** What [observe] would show for [key] now, without loading it: for the first frame of a screen, before it collects. */
    fun <T> current(key: String): LoadState<T> {
        @Suppress("UNCHECKED_CAST")
        return (entries.value[key]?.state?.value ?: LoadState.Loading) as LoadState<T>
    }

    /**
     * Loads [key] again, as pull to refresh and "Try again" do, and returns once it is loaded while a screen
     * shows it; at once when none does.
     */
    suspend fun refresh(key: String) {
        val entry = entries.value[key] ?: return
        val target = entry.bump()
        if (entry.observed) entry.loaded.first { it >= target }
    }

    /**
     * Keeps [value] as [key]'s content, loaded now: for a change whose answer is the whole new data, such as
     * the notification settings', so the screen shows the server's answer without loading it again.
     */
    suspend fun <T> put(
        key: String,
        value: T,
    ) = entryFor(key).put(value)

    /**
     * Keeps what [more] makes as [key]'s content, after any load in progress, without counting as a load: for the
     * next page of a paged list ([PagedQuery]), so an invalidation meanwhile still loads it again. [more] answers
     * null to leave the content as it is; nothing changes while nothing is loaded.
     */
    suspend fun <T : Any> extend(
        key: String,
        more: () -> T?,
    ) {
        entries.value[key]?.extend(more)
    }

    /** Invalidates [prefix] and every key under it. */
    fun invalidate(prefix: String) {
        entries.value.forEach { (key, entry) -> if (key == prefix || key.startsWith("$prefix/")) entry.bump() }
    }

    /** Invalidates every key, as a `refetch-all` catch-up or a new stream asks. */
    fun invalidateAll() {
        entries.value.values.forEach { it.bump() }
    }

    /** Drops every cached value; a screen still showing one sees Loading and loads anew. */
    override suspend fun clear() {
        entries.value.values.forEach { it.reset() }
        entries.update { current -> current.filterValues { it.observed } }
    }

    private fun entryFor(key: String): Entry {
        entries.value[key]?.let { return it }
        val created = Entry()
        return entries.updateAndGet { current -> if (key in current) current else current + (key to created) }.getValue(key)
    }

    private inner class Entry {
        val state = MutableStateFlow<LoadState<Any?>>(LoadState.Loading)

        /** Raised by each invalidation; a load brings [loaded] up to it. */
        val version = MutableStateFlow(0)
        val loaded = MutableStateFlow(-1)
        private val mutex = Mutex()

        val observed: Boolean get() = state.subscriptionCount.value > 0

        fun bump(): Int = version.updateAndGet { it + 1 }

        fun reset() {
            state.value = LoadState.Loading
            loaded.value = -1
            bump()
        }

        // After any load in progress, which it supersedes; it counts as loading the latest version.
        suspend fun put(value: Any?) =
            mutex.withLock {
                state.value = LoadState.Content(value, clock.now())
                loaded.value = version.value
            }

        // When it was loaded and whether its last refresh failed stay: only a load makes the content fresh.
        suspend fun extend(more: () -> Any?) =
            mutex.withLock {
                val current = state.value as? LoadState.Content ?: return@withLock
                state.value = current.copy(data = more() ?: return@withLock)
            }

        suspend fun load(
            target: Int,
            fetch: suspend () -> Any?,
        ) = mutex.withLock {
            // Another screen showing the same key loaded it already.
            if (loaded.value >= target) return@withLock
            val current = state.value
            if (current is LoadState.Error) state.value = LoadState.Loading
            state.value =
                try {
                    LoadState.Content(fetch(), clock.now())
                } catch (cancelled: CancellationException) {
                    if (current is LoadState.Error) state.value = current
                    throw cancelled
                } catch (failure: Exception) {
                    if (current is LoadState.Content) current.copy(staleError = failure) else LoadState.Error(failure)
                }
            loaded.value = target
        }
    }
}
