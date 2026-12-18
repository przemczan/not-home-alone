package com.nothomealone.time

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.take
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Clock
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlin.time.Instant

@OptIn(ExperimentalCoroutinesApi::class)
class TickersTest {
    /** A clock on the test's virtual time, from [start]. */
    private fun TestScope.clockFrom(start: Instant): Clock =
        object : Clock {
            override fun now(): Instant = start + currentTime.milliseconds
        }

    @Test
    fun todayMovesOnAtMidnightInTheZone() =
        runTest {
            // 23:50 in Warsaw on Monday 21 December.
            val start = Instant.parse("2026-12-21T22:50:00Z")

            val days = todayIn(WARSAW, clockFrom(start)).take(2).toList()

            assertEquals(listOf(LocalDate(2026, 12, 21), LocalDate(2026, 12, 22)), days)
            assertEquals(10.minutes.inWholeMilliseconds, currentTime)
        }

    @Test
    fun todayMovesOnAtMidnightAcrossADaylightSavingChange() =
        runTest {
            // 23:30 in Warsaw on Saturday 27 March 2027; the clocks go forward at 02:00 the next night, so that day
            // is 23 hours long.
            val start = Instant.parse("2027-03-27T22:30:00Z")

            val days = todayIn(WARSAW, clockFrom(start)).take(3).toList()

            assertEquals(listOf(LocalDate(2027, 3, 27), LocalDate(2027, 3, 28), LocalDate(2027, 3, 29)), days)
        }

    @Test
    fun todayRollsOverAtTheNextMidnightInTheZone() {
        assertEquals(
            Instant.parse("2026-10-19T22:00:00Z"),
            nextRollOver(Instant.parse("2026-10-19T21:59:00Z"), WARSAW),
        )
        // At midnight itself, today has just begun: the next roll-over is a day on.
        assertEquals(
            Instant.parse("2026-10-20T22:00:00Z"),
            nextRollOver(Instant.parse("2026-10-19T22:00:00Z"), WARSAW),
        )
    }

    @Test
    fun theNightTheClocksGoBackIsTwentyFiveHoursLong() {
        // Warsaw leaves summer time on 25 October 2026: its midnights are 22:00Z before and 23:00Z after.
        assertEquals(
            Instant.parse("2026-10-25T23:00:00Z"),
            nextRollOver(Instant.parse("2026-10-24T22:00:00Z"), WARSAW),
        )
    }

    @Test
    fun nowMovesOnAtEachWholeMinute() =
        runTest {
            val start = Instant.parse("2026-12-21T09:30:20Z")

            val times = nowEachMinute(clockFrom(start)).take(3).toList()

            assertEquals(
                listOf(start, Instant.parse("2026-12-21T09:31:00Z"), Instant.parse("2026-12-21T09:32:00Z")),
                times,
            )
            assertEquals((40.seconds + 1.minutes).inWholeMilliseconds, currentTime)
        }

    @Test
    fun atAWholeMinuteTheNextIsAMinuteOn() {
        assertEquals(Instant.parse("2026-12-21T09:31:00Z"), nextMinute(Instant.parse("2026-12-21T09:30:00Z")))
    }

    private companion object {
        val WARSAW: TimeZone = TimeZone.of("Europe/Warsaw")
    }
}
