package com.nothomealone.location.phone

import com.nothomealone.shoppinglist.TestClock
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds

class ModeSwitcherTest {
    private val clock = TestClock(START)
    private val switcher = ModeSwitcher(clock)

    private fun after(duration: Duration) {
        clock.now += duration
        switcher.check()
    }

    private fun fixNow(metresNorth: Double = 0.0) = switcher.onFixes(listOf(fix(clock.now, metresNorth)))

    @Test
    fun startsMovingAndFallsBackToStillWithoutAnyFix() {
        assertEquals(LocationMode.Moving, switcher.mode.value)
        assertEquals(START + LocationTuning.stillAfter, switcher.nextCheck.value)

        after(LocationTuning.stillAfter - 1.seconds)
        assertEquals(LocationMode.Moving, switcher.mode.value)
        after(1.seconds)
        assertEquals(LocationMode.Still, switcher.mode.value)
        assertNull(switcher.nextCheck.value)
    }

    @Test
    fun turnsStillOnceTheFixesCoverTheSpanWithinTheRadius() {
        fixNow()
        after(2.minutes)
        fixNow(metresNorth = 60.0)
        after(2.minutes)
        fixNow(metresNorth = 90.0)
        assertEquals(LocationMode.Moving, switcher.mode.value)

        // The first fix is five minutes old now: every fix since stayed within 100 m.
        after(1.minutes)
        assertEquals(LocationMode.Still, switcher.mode.value)
    }

    @Test
    fun aFixFartherThanTheRadiusStartsTheSpanAgain() {
        fixNow()
        after(3.minutes)
        fixNow(metresNorth = 150.0)
        after(2.minutes)
        assertEquals(LocationMode.Moving, switcher.mode.value)
        assertEquals(clock.now + 3.minutes, switcher.nextCheck.value)

        after(3.minutes)
        assertEquals(LocationMode.Still, switcher.mode.value)
    }

    @Test
    fun aFixTheSourceKeptFromBeforeDoesntEndMovingSooner() {
        switcher.onFixes(listOf(fix(START - 10.minutes)))

        assertEquals(LocationMode.Moving, switcher.mode.value)
        assertEquals(START + LocationTuning.stillAfter, switcher.nextCheck.value)
    }

    @Test
    fun movementSignalsSwitchBetweenStillAndMoving() {
        switcher.onSignal(MovementSignal.Stopped)
        assertEquals(LocationMode.Still, switcher.mode.value)

        after(10.minutes)
        switcher.onSignal(MovementSignal.Started)
        assertEquals(LocationMode.Moving, switcher.mode.value)
        // Moving began now, so it lasts at least the span from now.
        assertEquals(clock.now + LocationTuning.stillAfter, switcher.nextCheck.value)
    }

    @Test
    fun liveLastsAfterTheLastCallThenGivesBackTheModeBefore() {
        switcher.onSignal(MovementSignal.Stopped)
        switcher.goLive()
        assertEquals(LocationMode.Live, switcher.mode.value)

        after(3.minutes)
        switcher.goLive()
        after(4.minutes)
        assertEquals(LocationMode.Live, switcher.mode.value)

        after(1.minutes)
        assertEquals(LocationMode.Still, switcher.mode.value)
    }

    @Test
    fun movementWhileLiveChangesTheModeLiveGivesBack() {
        switcher.onSignal(MovementSignal.Stopped)
        switcher.goLive()
        after(2.minutes)
        switcher.onSignal(MovementSignal.Started)
        assertEquals(LocationMode.Live, switcher.mode.value)

        after(3.minutes)
        assertEquals(LocationMode.Moving, switcher.mode.value)
    }

    @Test
    fun saysWhetherThePhoneMovesOnlyOnceSomethingToldAndUnderLiveToo() {
        switcher.goLive()
        fixNow()
        assertNull(switcher.moving)

        after(1.minutes)
        fixNow(metresNorth = 150.0)
        assertEquals(LocationMode.Live, switcher.mode.value)
        assertEquals(true, switcher.moving)

        switcher.onSignal(MovementSignal.Stopped)
        assertEquals(LocationMode.Live, switcher.mode.value)
        assertEquals(false, switcher.moving)
    }

    @Test
    fun aLiveRequestOlderThanLiveModeLastsChangesNothing() {
        switcher.goLive(at = START - LocationTuning.liveFor)

        assertEquals(LocationMode.Moving, switcher.mode.value)
    }
}
