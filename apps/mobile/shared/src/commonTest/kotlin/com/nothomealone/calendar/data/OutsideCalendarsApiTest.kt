package com.nothomealone.calendar.data

import app.cash.turbine.test
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import io.ktor.http.HttpMethod
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import kotlinx.datetime.LocalDate
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotNull

/** Outside calendars and their events through [ApiCalendarRepository]. */
class OutsideCalendarsApiTest {
    private val server = CalendarServer()
    private val repository = server.repository

    @Test
    fun theOccurrencesAreAskedForWithOutsideEventsAndMapThem() =
        runTest {
            server.occurrencesJson = OUTSIDE_OCCURRENCES_JSON
            val day = LocalDate(2026, 12, 21)
            repository.occurrences(OccurrenceRange(day, day, "Europe/Warsaw", takingPart = false)).test {
                awaitItem()
                val holidays =
                    outsideEvent(
                        id = "o2",
                        title = "",
                        place = "",
                        description = "",
                        allDay = true,
                        start = "2026-12-23",
                        end = "2026-12-31",
                    )
                assertEquals(listOf(outsideEvent(), holidays), assertIs<LoadState.Content<List<CalendarItem>>>(awaitItem()).data)
            }
            assertEquals("true", server.lastRequest.url.parameters["outside"])
        }

    @Test
    fun theListLoadsEvenWithAnErrorNewerThanTheApp() =
        runTest {
            server.outsideCalendarError = "gone-fishing"
            repository.outsideCalendars.test {
                awaitItem()
                val calendar = assertIs<LoadState.Content<List<OutsideCalendar>>>(awaitItem()).data.single()

                assertEquals(OutsideCalendarError.Unknown, calendar.error)
                assertEquals(outsideCalendar(skippedEvents = 3, lastUpdatedAt = calendar.lastUpdatedAt), calendar.copy(error = null))
            }
        }

    @Test
    fun aChangeLoadsTheListAgainAndSendsOnlyWhatChanged() =
        runTest {
            repository.outsideCalendars.test {
                awaitItem()
                val before = assertIs<LoadState.Content<List<OutsideCalendar>>>(awaitItem())

                repository.replaceOutsideCalendarLink("school", " $LINK ")

                assertFalse(before == awaitItem())
                cancelAndIgnoreRemainingEvents()
            }
            val (request, body) = server.requests.first { it.first.method == HttpMethod.Patch }
            assertEquals("/api/v1/calendar/outside-calendars/school", request.url.encodedPath)
            assertEquals(mapOf("link" to JsonPrimitive(LINK)), Json.parseToJsonElement(body).jsonObject.toMap())
        }

    @Test
    fun aRefusedLinkIsNamedAndNoMessageHoldsIt() =
        runTest {
            server.problem = """{"type":"/problems/outside-calendar-link-not-allowed","title":"Not allowed","status":400}"""

            val refused =
                assertFailsWith<OutsideCalendarException> { repository.addOutsideCalendar(LINK, "School", "teal", private = false) }

            assertEquals(OutsideCalendarRefusal.LinkNotAllowed, refused.refusal)
            assertFalse(LINK in refused.stackTraceToString())
        }

    @Test
    fun aRefreshAskedForTooOftenSaysWhenItMayBeAgain() {
        val problem = ApiProblemException(ApiProblem("/problems/rate-limited", "Too many", 429), headersOf("Retry-After", "1800"))

        assertNotNull(assertIs<OutsideCalendarRefusal.RateLimited>(problem.outsideCalendarRefusal()).retryAt)
    }

    private companion object {
        const val LINK = "https://school.example/secret.ics"
    }
}
