package com.nothomealone.data.cache

import app.cash.turbine.ReceiveTurbine
import app.cash.turbine.test
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs

@OptIn(ExperimentalCoroutinesApi::class)
class PagedQueryTest {
    private val cache = QueryCache()

    /** The server's list, as it is now: [PAGES] pages of two items, each named for the version it is at. */
    private var version = 1

    /** Every page asked for, by its cursor, null for the first. */
    private val asked = mutableListOf<String?>()

    /** Pages that answer only once their gate opens, by cursor. */
    private val held = mutableMapOf<String, CompletableDeferred<Unit>>()

    private val paged =
        PagedQuery<String, Shown>(
            cache,
            "tasks/completed",
            fetchPage = { cursor ->
                asked += cursor
                val index = cursor?.toInt() ?: 0
                val items = listOf("v$version-${index * 2}", "v$version-${index * 2 + 1}")
                cursor?.let { held[it]?.await() }
                Page(items, (index + 1).takeIf { it < PAGES }?.toString())
            },
            present = ::Shown,
        )

    @Test
    fun loadingMoreAddsTheNextPageUntilTheLast() =
        runTest {
            paged.state.test {
                skipItems(1)
                assertEquals(Shown(listOf("v1-0", "v1-1"), hasMore = true), awaitContent())

                paged.loadMore()
                assertEquals(listOf("v1-0", "v1-1", "v1-2", "v1-3"), awaitContent().items)
                paged.loadMore()
                assertEquals(Shown(listOf("v1-0", "v1-1", "v1-2", "v1-3", "v1-4", "v1-5"), hasMore = false), awaitContent())
                paged.loadMore()
                expectNoEvents()
            }
            assertEquals(listOf(null, "1", "2"), asked)
        }

    @Test
    fun anInvalidationLoadsAgainAsManyPagesAsWereLoaded() =
        runTest {
            paged.state.test {
                skipItems(2)
                paged.loadMore()
                awaitContent()

                version = 2
                cache.invalidate("tasks")

                assertEquals(Shown(listOf("v2-0", "v2-1", "v2-2", "v2-3"), hasMore = true), awaitContent())
            }
            assertEquals(listOf(null, "1", null, "1"), asked)
        }

    @Test
    fun aPageAskedForBeforeTheListLoadedAgainIsDropped() =
        runTest {
            paged.state.test {
                skipItems(2)
                val gate = CompletableDeferred<Unit>()
                held["1"] = gate
                val more = launch { paged.loadMore() }
                runCurrent()

                version = 2
                cache.invalidate("tasks")
                assertEquals(Shown(listOf("v2-0", "v2-1"), hasMore = true), awaitContent())

                // The first version's next page answers after the list loaded again: it doesn't follow it.
                gate.complete(Unit)
                more.join()
                expectNoEvents()

                paged.loadMore()
                assertEquals(listOf("v2-0", "v2-1", "v2-2", "v2-3"), awaitContent().items)
            }
        }

    private suspend fun ReceiveTurbine<LoadState<Shown>>.awaitContent(): Shown = assertIs<LoadState.Content<Shown>>(awaitItem()).data

    private data class Shown(
        val items: List<String>,
        val hasMore: Boolean,
    )

    private companion object {
        const val PAGES = 3
    }
}
