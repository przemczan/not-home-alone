package com.nothomealone.data.cache

import kotlin.time.Instant

/** Where a screen's data stands (docs/mobile-app/decisions/0017): what ScreenState draws. */
sealed interface LoadState<out T> {
    /** Nothing loaded yet: the skeleton (design 11.1). */
    data object Loading : LoadState<Nothing>

    /**
     * Loaded at [loadedAt]. A [staleError] says the last refresh failed, so the content stays with when it
     * was loaded and "Try again" over it (design 11.8).
     */
    data class Content<out T>(
        val data: T,
        val loadedAt: Instant,
        val staleError: Exception? = null,
    ) : LoadState<T>

    /** Failed with nothing loaded: what failed and "Try again" (design 11.7). */
    data class Error(
        val cause: Exception,
    ) : LoadState<Nothing>
}

/** The same state with its content made by [transform]: what a screen draws from what was loaded. */
fun <T, R> LoadState<T>.mapContent(transform: (T) -> R): LoadState<R> =
    when (this) {
        is LoadState.Content -> LoadState.Content(transform(data), loadedAt, staleError)
        is LoadState.Error -> this
        LoadState.Loading -> LoadState.Loading
    }
