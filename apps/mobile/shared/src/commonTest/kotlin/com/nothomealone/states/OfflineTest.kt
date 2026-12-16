package com.nothomealone.states

import com.nothomealone.platform.NetworkMonitor
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Instant

@OptIn(ExperimentalCoroutinesApi::class)
class OfflineTest {
    private val network = MutableStateFlow<String?>("wifi")
    private val networkMonitor =
        object : NetworkMonitor {
            override val network = this@OfflineTest.network
        }
    private val lostAt = Instant.parse("2026-12-16T08:30:00Z")
    private val clock =
        object : Clock {
            override fun now() = lostAt
        }

    @Test
    fun offlineSinceTheConnectionWent() =
        runTest {
            val state = OfflineState(networkMonitor, clock)
            assertNull(state.offline.first())

            network.value = null
            assertEquals(Offline(since = lostAt), state.offline.first())
        }

    @Test
    fun startingOfflineHasNoTime() =
        runTest {
            network.value = null
            assertEquals(Offline(since = null), OfflineState(networkMonitor, clock).offline.first())
        }

    @Test
    fun theGuardActsWhileOnline() =
        runTest {
            val offline = MutableStateFlow(false)
            var snackbars = 0
            var actions = 0
            val guard = OfflineGuard(offline, backgroundScope) { snackbars++ }

            guard.guard { actions++ }
            runCurrent()

            assertEquals(1, actions)
            assertEquals(0, snackbars)
        }

    @Test
    fun theGuardSaysWhyWhileOffline() =
        runTest {
            val offline = MutableStateFlow(true)
            var snackbars = 0
            var actions = 0
            val guard = OfflineGuard(offline, backgroundScope) { snackbars++ }

            guard.guard { actions++ }
            runCurrent()

            assertEquals(0, actions)
            assertEquals(1, snackbars)
            assertTrue(guard.isOffline.value)
        }
}
