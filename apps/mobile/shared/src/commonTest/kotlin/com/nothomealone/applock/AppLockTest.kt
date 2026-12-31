package com.nothomealone.applock

import com.nothomealone.auth.Family
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.platform.AppForeground
import com.nothomealone.platform.DeviceSettings
import com.nothomealone.platform.InMemoryPreferences
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds

@OptIn(ExperimentalCoroutinesApi::class)
class AppLockTest {
    private val server = ServerAddress.fromSaved("home.nowak.family")!!
    private val signedIn = SessionState.SignedIn(server, SignedInMember("m1", "Anna", isAdmin = false), Family("Nowakowie"))

    private val settings = DeviceSettings(InMemoryPreferences())
    private val session = MutableStateFlow<SessionState>(signedIn)
    private val trips = AppTrips()
    private val prompt = FakeUnlockPrompt()
    private val foreground = FakeForeground()
    private var now = Duration.ZERO
    private var dropped = 0

    private fun newLock() =
        AppLock(
            deviceSettings = settings,
            prompt = prompt,
            trips = trips,
            foreground = foreground,
            session = session,
            timeSinceStart = { now },
            scope = CoroutineScope(Dispatchers.Unconfined),
            dropWaiting = { dropped++ },
        )

    /** The app just opened from closed, with the lock [on], if any. */
    private suspend fun TestScope.opened(on: LockAgain?): AppLock {
        settings.setAppLockAgain(on?.name)
        val lock = newLock()
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { lock.run() }
        return lock
    }

    private suspend fun TestScope.unlocked(on: LockAgain): AppLock = opened(on).also { it.unlock("Unlock") }

    private fun awayFor(time: Duration) {
        foreground.inForeground.value = false
        now += time
        foreground.inForeground.value = true
    }

    @Test
    fun coversTheScreensUntilTheSettingIsRead() = assertTrue(newLock().state.value.covers)

    @Test
    fun openedFromClosedItAsksOnlyWhenOn() =
        runTest {
            assertFalse(opened(on = null).state.value.covers)

            val lock = opened(on = LockAgain.AfterFifteenMinutes)
            assertEquals(AppLockPhase.Locked, lock.state.value.phase)
            assertTrue(lock.state.value.promptDue)

            lock.unlock("Unlock")
            assertFalse(lock.state.value.covers)
            // The activity was closed while the process ran on.
            lock.openedFromClosed()
            assertEquals(AppLockPhase.Locked, lock.state.value.phase)
        }

    @Test
    fun locksOnceAwayForTheChosenTime() =
        runTest {
            LockAgain.entries.forEach { chosen ->
                val lock = unlocked(chosen)
                if (chosen != LockAgain.AtOnce) {
                    awayFor(chosen.after - 1.seconds)
                    assertEquals(AppLockPhase.Open, lock.state.value.phase, "$chosen, a second less")
                }
                awayFor(chosen.after)
                assertEquals(AppLockPhase.Locked, lock.state.value.phase, "$chosen")
            }
        }

    @Test
    fun isCoveredFromTheMomentItLeaves() =
        runTest {
            val lock = unlocked(LockAgain.AfterFiveMinutes)
            foreground.inForeground.value = false
            assertTrue(lock.state.value.covers)
        }

    @Test
    fun isCoveredWhileNotInUseUnlessTheAppAskedForIt() =
        runTest {
            val lock = unlocked(LockAgain.AtOnce)
            lock.setInUse(false)
            assertTrue(lock.state.value.covers)
            lock.setInUse(true)
            assertFalse(lock.state.value.covers)

            trips.start()
            lock.setInUse(false)
            assertFalse(lock.state.value.covers)

            val off = opened(on = null)
            trips.end()
            off.setInUse(false)
            assertFalse(off.state.value.covers)
        }

    @Test
    fun aTripMayTakeUpToAMinuteAndCoversOneTimeAway() =
        runTest {
            val lock = unlocked(LockAgain.AtOnce)
            trips.start()
            awayFor(59.seconds)
            assertEquals(AppLockPhase.Open, lock.state.value.phase)

            awayFor(1.seconds)
            assertEquals(AppLockPhase.Locked, lock.state.value.phase)

            lock.unlock("Unlock")
            trips.start()
            awayFor(1.minutes)
            assertEquals(AppLockPhase.Locked, lock.state.value.phase)
        }

    @Test
    fun aCancelOrAFailureStaysLockedAndAsksByItselfOnlyOnTheNextReturn() =
        runTest {
            val lock = opened(LockAgain.AfterOneMinute)
            prompt.answer = UnlockResult.Cancelled
            lock.unlock("Unlock")
            assertEquals(AppLockPhase.Locked, lock.state.value.phase)
            assertFalse(lock.state.value.promptDue)
            assertFalse(lock.state.value.lastTryFailed)

            prompt.answer = UnlockResult.Failed
            lock.unlock("Unlock")
            assertTrue(lock.state.value.lastTryFailed)
            assertFalse(lock.state.value.promptDue)

            // Even a moment away: once locked, it stays locked.
            awayFor(1.seconds)
            assertEquals(AppLockPhase.Locked, lock.state.value.phase)
            assertTrue(lock.state.value.promptDue)
        }

    @Test
    fun aPromptWithAScreenOfItsOwnDoesNotOpenAnother() =
        runTest {
            val lock = opened(LockAgain.AtOnce)
            val answer = CompletableDeferred<UnlockResult>()
            prompt.waitFor = answer
            val asked = launch(UnconfinedTestDispatcher(testScheduler)) { lock.unlock("Unlock") }
            awayFor(10.seconds)
            assertFalse(lock.state.value.promptDue)

            answer.complete(UnlockResult.Unlocked)
            asked.join()
            assertEquals(AppLockPhase.Open, lock.state.value.phase)
        }

    @Test
    fun withNoScreenLockItStaysLockedWithoutAsking() =
        runTest {
            val lock = opened(LockAgain.AfterOneMinute)
            prompt.screenLock = false
            lock.unlock("Unlock")

            assertEquals(0, prompt.asked)
            assertFalse(lock.state.value.hasScreenLock)
            assertEquals(AppLockPhase.Locked, lock.state.value.phase)
        }

    @Test
    fun switchingItOnOrOffTakesUnlocking() =
        runTest {
            val lock = opened(on = null)
            prompt.answer = UnlockResult.Cancelled
            lock.switch(on = true, title = "Switch on")
            assertNull(settings.appLockAgain())

            prompt.answer = UnlockResult.Unlocked
            lock.switch(on = true, title = "Switch on")
            assertEquals(LockAgain.AfterOneMinute, lock.state.value.lockAgain)
            assertEquals(LockAgain.AfterOneMinute.name, settings.appLockAgain())
            assertFalse(lock.state.value.covers)

            lock.switch(on = false, title = "Switch off")
            assertFalse(lock.state.value.isOn)
            assertNull(settings.appLockAgain())
        }

    @Test
    fun theSessionEndingSwitchesItOffAndDropsWhatWaited() =
        runTest {
            val lock = opened(LockAgain.AfterFiveMinutes)
            assertEquals(0, dropped)

            session.value = SessionState.SignedOut(server)

            assertFalse(lock.state.value.covers)
            assertFalse(lock.state.value.isOn)
            assertNull(settings.appLockAgain())
            assertEquals(1, dropped)
        }

    private class FakeForeground : AppForeground {
        override val inForeground = MutableStateFlow(true)
    }
}
