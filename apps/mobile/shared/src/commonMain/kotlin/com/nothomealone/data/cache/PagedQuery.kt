package com.nothomealone.data.cache

import kotlinx.coroutines.flow.Flow

/** One page of a list the server answers a page at a time: its items, and where the next page starts, null after the last. */
class Page<out T>(
    val items: List<T>,
    val nextCursor: String?,
)

/**
 * A list the server answers a page at a time, kept under [key] as the pages loaded so far, as the web's infinite
 * queries keep it: loading it again, as an invalidation or a refresh does, loads as many pages as were loaded, so
 * the list stays as long as it was shown, and [loadMore] adds the next page. [present] makes what the screen shows
 * of the items, with whether another page is there.
 *
 * Only the key's loads and [loadMore]'s [QueryCache.extend] change the pages, one at a time under the key's own
 * lock, and neither takes another lock: a page asked for before the list loaded again is dropped, rather than put
 * onto pages it no longer follows.
 */
class PagedQuery<T, R : Any>(
    private val queryCache: QueryCache,
    private val key: String,
    private val fetchPage: suspend (cursor: String?) -> Page<T>,
    private val present: (items: List<T>, hasMore: Boolean) -> R,
) {
    /** The pages loaded last; each load or page added replaces it, so [loadMore] tells by identity whether it moved. */
    private var loaded: Pages<T>? = null

    val state: Flow<LoadState<R>> = queryCache.observe(key) { load() }

    /** Loads the next page onto the ones loaded, unless the last one is; a failure throws. */
    suspend fun loadMore() {
        val current = loaded ?: return
        val cursor = current.nextCursor ?: return
        val page = fetchPage(cursor)
        queryCache.extend(key) {
            // Loaded again meanwhile, from its first page: this page follows the pages that load replaced.
            if (loaded !== current) return@extend null
            val more = current + page
            loaded = more
            toValue(more)
        }
    }

    private suspend fun load(): R {
        val wanted = loaded?.count ?: 1
        var pages = Pages(emptyList<T>(), null, count = 0) + fetchPage(null)
        while (pages.count < wanted) {
            val cursor = pages.nextCursor ?: break
            pages += fetchPage(cursor)
        }
        loaded = pages
        return toValue(pages)
    }

    private fun toValue(pages: Pages<T>): R = present(pages.items, pages.nextCursor != null)
}

/** The pages loaded so far: their items in order, where the next page starts, and how many there are. */
private class Pages<T>(
    val items: List<T>,
    val nextCursor: String?,
    val count: Int,
) {
    operator fun plus(page: Page<T>): Pages<T> = Pages(items + page.items, page.nextCursor, count + 1)
}
