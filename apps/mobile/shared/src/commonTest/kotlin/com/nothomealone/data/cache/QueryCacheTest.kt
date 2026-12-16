package com.nothomealone.data.cache

import app.cash.turbine.test
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertSame
import kotlin.time.Clock
import kotlin.time.Instant

class QueryCacheTest {
    private val loadedAt = Instant.parse("2026-12-15T08:00:00Z")
    private val cache = QueryCache(clock = FixedClock(loadedAt))

    @Test
    fun loadsWhenNothingIsCached() =
        runTest {
            cache.observe("notifications/list") { "first" }.test {
                assertEquals(LoadState.Loading, awaitItem())
                assertEquals(LoadState.Content("first", loadedAt), awaitItem())
            }
        }

    @Test
    fun showsWhatIsCachedWithoutLoadingAgain() =
        runTest {
            var loads = 0
            val fetch = suspend { ++loads }
            cache.observe("notifications/list", fetch).test {
                skipItems(1)
                assertEquals(1, assertIs<LoadState.Content<Int>>(awaitItem()).data)
            }
            cache.observe("notifications/list", fetch).test {
                assertEquals(1, assertIs<LoadState.Content<Int>>(awaitItem()).data)
                expectNoEvents()
            }
            assertEquals(1, loads)
        }

    @Test
    fun invalidatingAPrefixLoadsEveryKeyUnderItAgain() =
        runTest {
            var listLoads = 0
            var countLoads = 0
            var otherLoads = 0
            val list = cache.observe("notifications/list") { ++listLoads }
            val count = cache.observe("notifications/unread-count") { ++countLoads }
            val other = cache.observe("notificationsx") { ++otherLoads }
            list.test {
                skipItems(2)
                count.test {
                    skipItems(2)
                    other.test {
                        skipItems(2)
                        cache.invalidate("notifications")
                        expectNoEvents()
                    }
                    assertEquals(2, assertIs<LoadState.Content<Int>>(awaitItem()).data)
                }
                assertEquals(2, assertIs<LoadState.Content<Int>>(awaitItem()).data)
            }
            assertEquals(1, otherLoads)
        }

    @Test
    fun invalidatingAKeyNobodyShowsLoadsItWhenShownNext() =
        runTest {
            var loads = 0
            val fetch = suspend { ++loads }
            cache.observe("chat/rooms", fetch).test { skipItems(2) }
            cache.invalidateAll()
            cache.observe("chat/rooms", fetch).test {
                assertEquals(1, assertIs<LoadState.Content<Int>>(awaitItem()).data)
                assertEquals(2, assertIs<LoadState.Content<Int>>(awaitItem()).data)
            }
        }

    @Test
    fun aFailedRefreshKeepsTheContentMarkedStale() =
        runTest {
            val failure = IllegalStateException("offline")
            var fail = false
            cache.observe("chat/rooms") { if (fail) throw failure else "rooms" }.test {
                skipItems(2)
                fail = true
                cache.invalidate("chat/rooms")
                val stale = assertIs<LoadState.Content<String>>(awaitItem())
                assertEquals("rooms", stale.data)
                assertSame(failure, stale.staleError)
            }
        }

    @Test
    fun aFailureWithNothingCachedIsAnErrorAndTryAgainLoads() =
        runTest {
            var fail = true
            cache.observe("chat/rooms") { if (fail) throw IllegalStateException("offline") else "rooms" }.test {
                skipItems(1)
                assertIs<LoadState.Error>(awaitItem())
                fail = false
                cache.refresh("chat/rooms")
                // Loading may be passed over: a StateFlow keeps only the latest state.
                val loaded = awaitItem().let { if (it == LoadState.Loading) awaitItem() else it }
                assertEquals(LoadState.Content("rooms", loadedAt), loaded)
            }
        }

    @Test
    fun aPutValueShowsAtOnceWithoutLoadingAgain() =
        runTest {
            var loads = 0
            val fetch = suspend { "loaded ${++loads}" }
            cache.observe("settings/notifications", fetch).test {
                skipItems(2)
                cache.put("settings/notifications", "answered")
                assertEquals(LoadState.Content("answered", loadedAt), awaitItem())
                expectNoEvents()
            }
            cache.observe("settings/notifications", fetch).test {
                assertEquals("answered", assertIs<LoadState.Content<String>>(awaitItem()).data)
                expectNoEvents()
            }
            assertEquals(1, loads)
        }

    @Test
    fun signingOutDropsEverything() =
        runTest {
            var loads = 0
            val fetch = suspend { ++loads }
            cache.observe("chat/rooms", fetch).test { skipItems(2) }
            cache.clear()
            cache.observe("chat/rooms", fetch).test {
                assertEquals(LoadState.Loading, awaitItem())
                assertEquals(2, assertIs<LoadState.Content<Int>>(awaitItem()).data)
            }
        }

    private class FixedClock(
        private val now: Instant,
    ) : Clock {
        override fun now(): Instant = now
    }
}
