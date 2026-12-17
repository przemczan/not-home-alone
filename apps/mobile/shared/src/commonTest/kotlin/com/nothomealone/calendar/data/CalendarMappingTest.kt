package com.nothomealone.calendar.data

import com.nothomealone.api.infrastructure.ApiClient
import com.nothomealone.api.models.CreateCalendarEventRequestRepeat
import com.nothomealone.repeat.Repeat
import com.nothomealone.repeat.RepeatEnd
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals

class CalendarMappingTest {
    @Test
    fun everyRepeatComesBackAsItWentThroughTheServersJson() {
        val repeats =
            listOf(
                Repeat.Daily(3, RepeatEnd.Never),
                Repeat.Weekly(2, setOf(DayOfWeek.SUNDAY, DayOfWeek.MONDAY, DayOfWeek.FRIDAY), RepeatEnd.After(12)),
                Repeat.Monthly(1, 31, RepeatEnd.On(LocalDate(2027, 12, 31))),
                Repeat.Yearly(1, RepeatEnd.Never),
            )

        repeats.forEach { repeat -> assertEquals(repeat, throughJson(repeat)) }
    }

    @Test
    fun weekdaysAreIsoNumbersInOrder() {
        val weekly = Repeat.Weekly(1, setOf(DayOfWeek.SUNDAY, DayOfWeek.MONDAY, DayOfWeek.WEDNESDAY), RepeatEnd.Never)

        assertEquals(
            """{"unit":"week","interval":1,"weekdays":[1,3,7],"ends":{"kind":"never"}}""",
            compact.encodeToString(CreateCalendarEventRequestRepeat.serializer(), weekly.toApiRepeat()),
        )
    }

    private fun throughJson(repeat: Repeat): Repeat {
        val json = compact.encodeToString(CreateCalendarEventRequestRepeat.serializer(), repeat.toApiRepeat())
        return compact.decodeFromString(CreateCalendarEventRequestRepeat.serializer(), json).toRepeat()
    }

    private companion object {
        val compact = Json(ApiClient.JSON_DEFAULT) { prettyPrint = false }
    }
}
