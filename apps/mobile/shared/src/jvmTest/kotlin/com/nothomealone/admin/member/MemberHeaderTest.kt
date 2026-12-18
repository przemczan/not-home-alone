package com.nothomealone.admin.member

import com.nothomealone.profile.Birthday
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class MemberHeaderTest {
    private val today = MemberStates.today

    @Test
    fun aBirthdayPassedThisYearTurnsTheAgeOfNextYear() {
        assertEquals(43, turningAge(Birthday(day = 12, month = 3, year = 1984), today))
    }

    @Test
    fun aBirthdayStillToComeThisYearTurnsThisYearsAge() {
        assertEquals(10, turningAge(Birthday(day = 20, month = 12, year = 2016), today))
    }

    @Test
    fun aBirthdayTodayTurnsTodaysAge() {
        assertEquals(10, turningAge(Birthday(day = 18, month = 12, year = 2016), today))
    }

    @Test
    fun aBirthdayWithoutAYearTurnsNoAge() {
        assertNull(turningAge(Birthday(day = 12, month = 3), today))
    }

    @Test
    fun aBabyBeforeTheirFirstBirthdayTurnsNoAgeAndTurnsOneOnceItPassedThisYear() {
        assertNull(turningAge(Birthday(day = 20, month = 12, year = 2026), today))
        assertEquals(1, turningAge(Birthday(day = 1, month = 3, year = 2026), today))
    }
}
