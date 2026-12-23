package com.nothomealone.chat.ui.search

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlin.time.Duration.Companion.milliseconds

/** Where a [PagedSearch] is. */
sealed interface PagedSearchState<out T> {
    data object NothingTyped : PagedSearchState<Nothing>

    data class Searching(
        val query: String,
    ) : PagedSearchState<Nothing>

    data class Found<T>(
        val query: String,
        /** Newest first, as many pages as were asked for. */
        val items: List<T>,
        /** How many there are in all. */
        val total: Int,
        val nextPage: NextPage,
    ) : PagedSearchState<T>

    /** Nothing could be loaded. */
    data class Failed(
        val query: String,
        val cause: Exception,
    ) : PagedSearchState<Nothing>
}

/** The page after those found. */
sealed interface NextPage {
    /** Everything is loaded. */
    data object None : NextPage

    data class Waiting(
        val cursor: String,
    ) : NextPage

    data class Loading(
        val cursor: String,
    ) : NextPage

    data class Failed(
        val cursor: String,
    ) : NextPage
}

/** One page as the server answers it, and how many there are in all. */
class FoundPage<T>(
    val items: List<T>,
    val total: Int,
    val nextCursor: String?,
)

/**
 * Finds something on the server as the member types, a page at a time. The server is asked once they pause, and an
 * answer to an earlier text is dropped. With nothing typed it finds nothing, or everything when it [listsAll].
 */
class PagedSearch<T>(
    private val scope: CoroutineScope,
    private val keyOf: (T) -> String,
    private val listsAll: Boolean = false,
    private val loadPage: suspend (query: String, cursor: String?) -> FoundPage<T>,
) {
    private val mutableState = MutableStateFlow<PagedSearchState<T>>(PagedSearchState.NothingTyped)
    val state: StateFlow<PagedSearchState<T>> = mutableState.asStateFlow()

    private var query = ""
    private var running: Job? = null

    init {
        if (listsAll) search(afterPause = false)
    }

    /** What the member typed; the same text again asks for nothing. */
    fun onQuery(text: String) {
        val typed = text.trim()
        if (typed == query) return
        query = typed
        if (typed.isNotEmpty() || listsAll) {
            search(afterPause = typed.isNotEmpty())
        } else {
            running?.cancel()
            mutableState.value = PagedSearchState.NothingTyped
        }
    }

    /** "Try again" after the search failed. */
    fun retry() {
        if (mutableState.value is PagedSearchState.Failed) search(afterPause = false)
    }

    /** Looks for what is new since; what was found stays meanwhile, all its pages too when nothing is. */
    fun refresh() {
        val found = mutableState.value as? PagedSearchState.Found ?: return retry()
        val next = found.nextPage
        val kept = if (next is NextPage.Loading) found.copy(nextPage = NextPage.Waiting(next.cursor)) else found
        mutableState.value = kept
        run(onFailure = { kept }) {
            val page = loadPage(kept.query, null)
            val same = page.total == kept.total && page.items.map(keyOf) == kept.items.take(page.items.size).map(keyOf)
            if (same) kept else foundOf(kept.query, page.items, page)
        }
    }

    /** The end of what was found is near, or "Try again" on the page that failed. */
    fun loadMore() {
        val found = mutableState.value as? PagedSearchState.Found ?: return
        val cursor =
            when (val next = found.nextPage) {
                is NextPage.Waiting -> next.cursor
                is NextPage.Failed -> next.cursor
                is NextPage.Loading, NextPage.None -> return
            }
        mutableState.value = found.copy(nextPage = NextPage.Loading(cursor))
        run(onFailure = { found.copy(nextPage = NextPage.Failed(cursor)) }) {
            val page = loadPage(found.query, cursor)
            foundOf(found.query, found.items + page.items, page)
        }
    }

    private fun search(afterPause: Boolean) {
        val asked = query
        mutableState.value = PagedSearchState.Searching(asked)
        run(onFailure = { PagedSearchState.Failed(asked, it) }) {
            if (afterPause) delay(TYPING_PAUSE)
            val page = loadPage(asked, null)
            foundOf(asked, page.items, page)
        }
    }

    private fun foundOf(
        query: String,
        items: List<T>,
        page: FoundPage<T>,
    ) = PagedSearchState.Found(
        query = query,
        // One added or deleted meanwhile must not bring another twice.
        items = items.distinctBy(keyOf),
        total = page.total,
        nextPage = page.nextCursor?.let(NextPage::Waiting) ?: NextPage.None,
    )

    private fun run(
        onFailure: (Exception) -> PagedSearchState<T>,
        load: suspend () -> PagedSearchState<T>,
    ) {
        running?.cancel()
        running =
            scope.launch {
                mutableState.value =
                    try {
                        load()
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (failure: Exception) {
                        onFailure(failure)
                    }
            }
    }

    private companion object {
        /** Long enough that a word typed at a normal speed asks once. */
        val TYPING_PAUSE = 300.milliseconds
    }
}
