package com.nothomealone.calendar.data

import app.cash.turbine.test
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.FieldChange
import com.nothomealone.data.cache.LoadState
import com.nothomealone.repeat.Repeat
import com.nothomealone.repeat.RepeatEnd
import io.ktor.http.ContentType
import io.ktor.http.HttpMethod
import kotlinx.coroutines.test.runTest
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.time.Instant

class ApiCalendarRepositoryTest {
    private val server = CalendarServer()
    private val repository = server.repository

    @Test
    fun occurrencesMapBothKinds() =
        runTest {
            repository.occurrences(range).test {
                assertIs<LoadState.Loading>(awaitItem())
                val items = assertIs<LoadState.Content<List<CalendarItem>>>(awaitItem()).data

                assertEquals(
                    listOf(
                        CalendarItem.Occurrence(
                            eventId = "e1",
                            occurrence = "2026-12-21T18:00",
                            title = "Swimming",
                            place = "Pool",
                            category = EventCategory.Sport,
                            private = false,
                            ownerId = "m1",
                            participantIds = listOf("m1", "m2"),
                            repeats = true,
                            allDay = false,
                            start = "2026-12-21T18:00",
                            end = "2026-12-21T19:00",
                            timeZone = "Europe/Warsaw",
                            startsAt = Instant.parse("2026-12-21T17:00:00Z"),
                            endsAt = Instant.parse("2026-12-21T18:00:00Z"),
                            turns = null,
                        ),
                        CalendarItem.ProfileBirthday("birthday-m2", "m2", "Ola", LocalDate(2026, 12, 21), turns = 12),
                    ),
                    items,
                )
            }
            val query = server.lastRequest.url.parameters
            assertEquals("2026-12-21", query["from"])
            assertEquals("2026-12-27", query["to"])
            assertEquals("Europe/Warsaw", query["timeZone"])
            assertEquals("true", query["takingPart"])
        }

    @Test
    fun aRangeOfMoreThanTheMostDaysIsRefused() {
        val longest = range.copy(from = LocalDate(2026, 1, 1), to = LocalDate(2027, 2, 4))
        repository.occurrences(longest)

        assertFailsWith<IllegalArgumentException> { repository.occurrences(longest.copy(to = LocalDate(2027, 2, 5))) }
        assertFailsWith<IllegalArgumentException> { repository.occurrences(range.copy(to = LocalDate(2026, 12, 20))) }
    }

    @Test
    fun anEventMapsItsParticipantsAndRepeat() =
        runTest {
            repository.event("e1", "2026-12-21T18:00").test {
                assertIs<LoadState.Loading>(awaitItem())
                val event = assertIs<LoadState.Content<CalendarEvent>>(awaitItem()).data

                assertEquals(listOf(EventParticipant("m1", "Anna Nowak", false), EventParticipant("m9", "Ola", true)), event.participants)
                assertEquals(Repeat.Weekly(1, setOf(DayOfWeek.MONDAY, DayOfWeek.WEDNESDAY), RepeatEnd.After(10)), event.repeat)
                assertEquals(EventCategory.Sport, event.category)
                assertEquals("Bring towels", event.description)
            }
            assertEquals("2026-12-21T18:00", server.lastRequest.url.parameters["occurrence"])
        }

    @Test
    fun changingThisEventSendsItsOccurrenceAndOnlyWhatChanged() =
        runTest {
            repository.changeEvent("e1", CalendarEventChanges(title = "Swim", place = ""), EventScope.This, "2026-12-21T18:00")

            assertEquals(HttpMethod.Patch, server.lastRequest.method)
            assertEquals("/api/v1/calendar/events/e1", server.lastRequest.url.encodedPath)
            assertEquals(
                ContentType.Application.Json,
                server.lastRequest.body.contentType
                    ?.withoutParameters(),
            )
            assertJson(
                """{"scope":"this","occurrence":"2026-12-21T18:00","changes":{"title":"Swim","place":""}}""",
                server.lastBody,
            )
        }

    @Test
    fun changingThisAndFollowingSendsAClearedRepeatAsNull() =
        runTest {
            val changes = CalendarEventChanges(start = "2026-12-21T19:00", repeat = FieldChange(null), birthYear = FieldChange(2014))

            repository.changeEvent("e1", changes, EventScope.Following, "2026-12-21T18:00")

            assertJson(
                """{"scope":"following","occurrence":"2026-12-21T18:00",""" +
                    """"changes":{"start":"2026-12-21T19:00","repeat":null,"birthYear":2014}}""",
                server.lastBody,
            )
        }

    @Test
    fun changingAllEventsSendsTheNewRepeatAndAClearedYearOfBirth() =
        runTest {
            val changes =
                CalendarEventChanges(
                    allDay = true,
                    start = "2026-12-21",
                    end = "2026-12-21",
                    participantIds = listOf("m1", "m2"),
                    repeat = FieldChange(Repeat.Monthly(2, 21, RepeatEnd.On(LocalDate(2027, 6, 30)))),
                    birthYear = FieldChange(null),
                )

            repository.changeEvent("e1", changes, EventScope.Series, null)

            // An event made all-day sends no zone.
            assertJson(
                """{"scope":"series","changes":{"allDay":true,"start":"2026-12-21","end":"2026-12-21",""" +
                    """"participants":["m1","m2"],""" +
                    """"repeat":{"unit":"month","interval":2,"dayOfMonth":21,"ends":{"kind":"on","date":"2027-06-30"}},""" +
                    """"birthYear":null}}""",
                server.lastBody,
            )
        }

    @Test
    fun changingAnEventThatDoesNotRepeatSendsNoScope() =
        runTest {
            repository.changeEvent("e1", CalendarEventChanges(category = EventCategory.Meeting), scope = null, occurrence = null)

            assertJson("""{"changes":{"category":"meeting"}}""", server.lastBody)
        }

    @Test
    fun deletingSendsTheScopeAndOccurrenceInTheQuery() =
        runTest {
            repository.deleteEvent("e1", EventScope.This, "2026-12-21T18:00")
            val thisOne = server.lastRequest.url.parameters
            repository.deleteEvent("e1", EventScope.Following, "2026-12-21T18:00")
            val following = server.lastRequest.url.parameters
            repository.deleteEvent("e1", EventScope.Series, null)
            val series = server.lastRequest.url.parameters
            repository.deleteEvent("e2", null, null)
            val single = server.lastRequest

            assertEquals(listOf("this", "2026-12-21T18:00"), listOf(thisOne["scope"], thisOne["occurrence"]))
            assertEquals(listOf("following", "2026-12-21T18:00"), listOf(following["scope"], following["occurrence"]))
            assertEquals(listOf("series", null), listOf(series["scope"], series["occurrence"]))
            assertEquals(HttpMethod.Delete, single.method)
            assertEquals("/api/v1/calendar/events/e2", single.url.encodedPath)
            assertEquals(emptySet(), single.url.parameters.names())
        }

    @Test
    fun aRefusedFormBecomesItsFormError() =
        runTest {
            server.problem = problem("/problems/event-ends-before-start")

            val refused =
                assertFailsWith<EventFormException> {
                    repository.changeEvent("e1", CalendarEventChanges(end = "2026-12-20T10:00"), null, null)
                }

            assertEquals(EventFormError.EndsBeforeStart, refused.error)
        }

    @Test
    fun aRefusedNewEventBecomesItsFormError() =
        runTest {
            server.problem = problem("/problems/repeat-not-on-start")

            val refused = assertFailsWith<EventFormException> { repository.createEvent(newEvent) }

            assertEquals(EventFormError.RepeatNotOnStart, refused.error)
        }

    @Test
    fun anotherProblemStaysAsItIs() =
        runTest {
            server.problem = problem("/problems/validation-failed")

            assertFailsWith<ApiProblemException> { repository.createEvent(newEvent) }
        }

    @Test
    fun aNewEventSendsEveryFieldItHas() =
        runTest {
            repository.createEvent(newEvent)

            assertEquals(HttpMethod.Post, server.lastRequest.method)
            assertJson(
                """{"title":"Swimming","allDay":false,"start":"2026-12-21T18:00","end":"2026-12-21T19:00",""" +
                    """"description":"","place":"Pool","category":"sport","timeZone":"Europe/Warsaw","participants":["m1"],""" +
                    """"private":true,"repeat":{"unit":"week","interval":1,"weekdays":[1,7],"ends":{"kind":"never"}}}""",
                server.lastBody,
            )
        }

    @Test
    fun aChangeLoadsTheListsAgainAndKeepsTheAnswerAsItsEvent() =
        runTest {
            repository.occurrences(range).test {
                assertIs<LoadState.Loading>(awaitItem())
                assertIs<LoadState.Content<*>>(awaitItem())

                repository.shareEvent("e1")

                assertIs<LoadState.Content<*>>(awaitItem())
            }
            assertEquals(2, server.requests.count { (request) -> request.url.encodedPath == "/api/v1/calendar/occurrences" })

            repository.event("e1", "2026-12-21T18:00").test {
                assertEquals("Swimming", assertIs<LoadState.Content<CalendarEvent>>(awaitItem()).data.title)
            }
            assertEquals(
                0,
                server.requests.count { (request) ->
                    request.method == HttpMethod.Get && request.url.encodedPath.endsWith("/e1")
                },
            )
        }

    private fun assertJson(
        expected: String,
        actual: String,
    ) = assertEquals(Json.parseToJsonElement(expected), Json.parseToJsonElement(actual))

    private fun problem(type: String): String = """{"type":"$type","title":"Refused","status":400}"""

    private companion object {
        val range = OccurrenceRange(LocalDate(2026, 12, 21), LocalDate(2026, 12, 27), "Europe/Warsaw", takingPart = true)
        val newEvent =
            NewCalendarEvent(
                title = "Swimming",
                allDay = false,
                start = "2026-12-21T18:00",
                end = "2026-12-21T19:00",
                description = "",
                place = "Pool",
                category = EventCategory.Sport,
                timeZone = "Europe/Warsaw",
                participantIds = listOf("m1"),
                private = true,
                repeat = Repeat.Weekly(1, setOf(DayOfWeek.SUNDAY, DayOfWeek.MONDAY), RepeatEnd.Never),
                birthYear = null,
            )
    }
}
