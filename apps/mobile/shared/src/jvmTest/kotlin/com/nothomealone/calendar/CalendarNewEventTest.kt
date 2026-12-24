package com.nothomealone.calendar

import com.nothomealone.calendar.ui.event.EventFormRequest
import com.nothomealone.calendar.ui.event.formRequestOf
import com.nothomealone.calendar.view.EVENT_TITLE_MAX_LENGTH
import com.nothomealone.calendar.view.NewEventStart
import com.nothomealone.modules.NewEventRequest
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlin.test.Test
import kotlin.test.assertEquals

/** What the calendar's form starts with for another module's screen (docs/mobile-app/decisions/0031). */
class CalendarNewEventTest {
    @Test
    fun aDayStartsAnAllDayEventAndADayWithATimeATimedOne() {
        val day = LocalDate(2026, 12, 27)
        val evening = LocalDateTime(2026, 12, 27, 18, 30)

        assertEquals(
            EventFormRequest.New(NewEventStart.AllDay(day), title = "Film night?", titleTyped = false),
            formRequestOf(NewEventRequest("Film night?", NewEventRequest.Start.Day(day))),
        )
        assertEquals(
            EventFormRequest.New(NewEventStart.At(evening), title = "Film night?", titleTyped = false),
            formRequestOf(NewEventRequest("Film night?", NewEventRequest.Start.DayAndTime(evening))),
        )
    }

    @Test
    fun aLongTitleIsCutToAnEventsLimit() {
        val request = NewEventRequest("a".repeat(EVENT_TITLE_MAX_LENGTH + 5), NewEventRequest.Start.Day(LocalDate(2026, 12, 27)))

        assertEquals(EVENT_TITLE_MAX_LENGTH, formRequestOf(request).title.length)
    }
}
