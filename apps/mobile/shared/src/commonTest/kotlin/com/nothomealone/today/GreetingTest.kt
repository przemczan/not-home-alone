package com.nothomealone.today

import kotlinx.datetime.LocalTime
import kotlin.test.Test
import kotlin.test.assertEquals

class GreetingTest {
    @Test
    fun morningRunsFromFiveToNoon() {
        assertEquals(Greeting.Morning, greetingAt(LocalTime(5, 0)))
        assertEquals(Greeting.Morning, greetingAt(LocalTime(11, 59)))
    }

    @Test
    fun afternoonRunsFromNoonToSix() {
        assertEquals(Greeting.Afternoon, greetingAt(LocalTime(12, 0)))
        assertEquals(Greeting.Afternoon, greetingAt(LocalTime(17, 59)))
    }

    @Test
    fun eveningRunsFromSixToFiveInTheMorning() {
        assertEquals(Greeting.Evening, greetingAt(LocalTime(18, 0)))
        assertEquals(Greeting.Evening, greetingAt(LocalTime(0, 30)))
        assertEquals(Greeting.Evening, greetingAt(LocalTime(4, 59)))
    }

    @Test
    fun greetsByTheFirstName() {
        assertEquals("Anna", greetingName("Anna Nowak"))
        assertEquals("Ola", greetingName(" Ola "))
    }
}
