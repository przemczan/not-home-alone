package com.nothomealone.calendar.data

import app.cash.turbine.test
import com.nothomealone.comments.Comment
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.FieldChange
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.ResolvedLink
import com.nothomealone.links.StoredLink
import com.nothomealone.repeat.Repeat
import com.nothomealone.repeat.RepeatEnd
import io.ktor.http.ContentType
import io.ktor.http.HttpMethod
import kotlinx.coroutines.test.runTest
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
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
    fun findingEventsSendsWhatTheServerTakesAndMapsItsAnswer() =
        runTest {
            val found = repository.findEvents(" swim " + "x".repeat(SEARCH_QUERY_MAX_LENGTH))

            assertEquals(2, found.total)
            assertEquals(listOf("Swimming" to "2027-01-04T18:00"), found.events.map { it.title to it.occurrence })
            assertEquals(
                ("swim " + "x".repeat(SEARCH_QUERY_MAX_LENGTH)).take(SEARCH_QUERY_MAX_LENGTH),
                server.lastRequest.url.parameters["query"],
            )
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
    fun aPlaceLinkNoLongerAvailableBecomesItsFormError() =
        runTest {
            server.problem = """{"type":"/problems/validation-failed","title":"Refused","status":400,"reasons":["link-not-available"]}"""

            val refused = assertFailsWith<EventFormException> { repository.createEvent(newEvent) }

            assertEquals(EventFormError.PlaceLinkNotAvailable, refused.error)
        }

    @Test
    fun aNewEventSendsThePlacePickedAsALink() =
        runTest {
            repository.createEvent(newEvent.copy(place = "", placeLink = StoredLink("location", "p1")))

            val body = Json.parseToJsonElement(server.lastBody).jsonObject
            assertEquals(JsonPrimitive(""), body["place"])
            assertEquals(Json.parseToJsonElement("""{"module":"location","itemId":"p1"}"""), body["placeLink"])
        }

    @Test
    fun aChangeSendsAPlaceLinkPickedOrClearedAsNull() =
        runTest {
            repository.changeEvent("e1", CalendarEventChanges(placeLink = FieldChange(StoredLink("location", "p1"))), null, null)
            assertJson("""{"changes":{"placeLink":{"module":"location","itemId":"p1"}}}""", server.lastBody)

            repository.changeEvent("e1", CalendarEventChanges(place = "Pool", placeLink = FieldChange(null)), null, null)
            assertJson("""{"changes":{"place":"Pool","placeLink":null}}""", server.lastBody)
        }

    @Test
    fun anEventsPlaceLinkIsResolvedForTheMember() =
        runTest {
            server.eventJson =
                EVENT_JSON.replace(
                    """"placeLink":null""",
                    """"placeLink":{"state":"available","module":"location","itemId":"p1","title":"School","path":"/location/places/p1"}""",
                )

            repository.event("e1", "2026-12-21T18:00").test {
                assertIs<LoadState.Loading>(awaitItem())
                val event = assertIs<LoadState.Content<CalendarEvent>>(awaitItem()).data
                assertEquals(ResolvedLink.Available("location", "p1", "School", "/location/places/p1"), event.placeLink)
            }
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

    @Test
    fun aMadeLinkIsCachedWithoutItsAddress() =
        runTest {
            val made = repository.makeFeedLink(onlyTakingPart = true)

            assertEquals("https://home.example/api/v1/calendar/feed/abcdefghijkl_secret.ics", made.url)
            assertEquals("webcal://home.example/api/v1/calendar/feed/abcdefghijkl_secret.ics", made.webcalUrl)
            repository.feedLink.test {
                val cached = assertIs<LoadState.Content<CalendarFeedLink?>>(awaitItem()).data
                assertEquals(CalendarFeedLink(true, Instant.parse("2026-12-21T12:00:00Z"), lastFetchedAt = null), cached)
                assertFalse("secret" in cached.toString())
            }
            // The link was put from the answer, not loaded again.
            assertEquals(1, server.requests.size)
        }

    @Test
    fun upcomingBirthdaysMapBothKinds() =
        runTest {
            repository.upcomingBirthdays(LocalDate(2026, 12, 21), LocalDate(2027, 1, 20)).test {
                assertIs<LoadState.Loading>(awaitItem())
                val birthdays = assertIs<LoadState.Content<List<UpcomingBirthday>>>(awaitItem()).data

                assertEquals(
                    listOf(
                        UpcomingBirthday.Profile("m2", "Ola", LocalDate(2026, 12, 24), 12),
                        UpcomingBirthday.Event("e7", "2026-12-26T00:00", "Grandma", LocalDate(2026, 12, 26), null),
                    ),
                    birthdays,
                )
            }
            assertEquals("/api/v1/calendar/birthdays", server.lastRequest.url.encodedPath)
            assertEquals("2026-12-21", server.lastRequest.url.parameters["from"])
            assertEquals("2027-01-20", server.lastRequest.url.parameters["to"])
        }

    @Test
    fun theReminderSettingsAreLoadedAndMapped() =
        runTest {
            repository.reminderSettings.test {
                assertIs<LoadState.Loading>(awaitItem())
                assertEquals(
                    CalendarReminderSettings(ReminderChoice.Timed(30), ReminderChoice.Day(1, LocalTime(9, 0)), birthdays = null),
                    assertIs<LoadState.Content<CalendarReminderSettings>>(awaitItem()).data,
                )
            }
            assertEquals("/api/v1/calendar/reminder-settings", server.lastRequest.url.encodedPath)
        }

    @Test
    fun savingTheReminderSettingsSendsThemAsTheyAre() =
        runTest {
            val settings = CalendarReminderSettings(ReminderChoice.Timed(15), ReminderChoice.Day(0, LocalTime(8, 5)), birthdays = null)

            val saved = repository.setReminderSettings(settings)

            assertEquals(HttpMethod.Put, server.lastRequest.method)
            assertEquals("/api/v1/calendar/reminder-settings", server.lastRequest.url.encodedPath)
            assertJson(
                """{"timed":{"minutesBefore":15},"allDay":{"daysBefore":0,"time":"08:05"},"birthdays":null}""",
                server.lastBody,
            )
            // The answer, not the request, is what comes back.
            assertEquals(
                CalendarReminderSettings(ReminderChoice.Timed(30), ReminderChoice.Day(1, LocalTime(9, 0)), birthdays = null),
                saved,
            )
        }

    @Test
    fun myRemindersMapTheirKindSourceAndChoices() =
        runTest {
            repository.myReminders("e1", "2026-12-21T00:00").test {
                assertIs<LoadState.Loading>(awaitItem())
                val reminders = assertIs<LoadState.Content<MyEventReminders>>(awaitItem()).data

                assertEquals(
                    MyEventReminders(
                        own = listOf(ReminderChoice.Day(2, LocalTime(8, 30))),
                        kind = ReminderKind.AllDay,
                        source = ReminderSource.Own,
                        effective = listOf(ReminderChoice.Day(2, LocalTime(8, 30))),
                    ),
                    reminders,
                )
            }
            assertEquals("/api/v1/calendar/events/e1/my-reminders", server.lastRequest.url.encodedPath)
            assertEquals("2026-12-21T00:00", server.lastRequest.url.parameters["occurrence"])
        }

    @Test
    fun settingMyRemindersSendsTheChoicesWithTheirTimes() =
        runTest {
            val choices = listOf(ReminderChoice.Day(7, LocalTime(9, 0)), ReminderChoice.Timed(10))

            val saved = repository.setMyReminders("e1", "2026-12-21T00:00", choices)

            assertEquals(HttpMethod.Put, server.lastRequest.method)
            assertEquals("/api/v1/calendar/events/e1/my-reminders", server.lastRequest.url.encodedPath)
            assertEquals("2026-12-21T00:00", server.lastRequest.url.parameters["occurrence"])
            assertJson("""{"choices":[{"daysBefore":7,"time":"09:00"},{"minutesBefore":10}]}""", server.lastBody)
            assertEquals(ReminderSource.Own, saved.source)
        }

    @Test
    fun resettingMyRemindersMapsTheDefaultTheyFallBackTo() =
        runTest {
            server.myReminders =
                """{"own":null,"kind":"timed","effective":{"source":"default","choices":[{"minutesBefore":30}]}}"""

            val reset = repository.resetMyReminders("e1", "2026-12-21T18:00")

            assertEquals(HttpMethod.Delete, server.lastRequest.method)
            assertEquals("/api/v1/calendar/events/e1/my-reminders", server.lastRequest.url.encodedPath)
            assertEquals("2026-12-21T18:00", server.lastRequest.url.parameters["occurrence"])
            assertEquals(
                MyEventReminders(null, ReminderKind.Timed, ReminderSource.Default, listOf(ReminderChoice.Timed(30))),
                reset,
            )
        }

    @Test
    fun commentsAreListedAddedAndDeletedAtTheirOccurrence() =
        runTest {
            repository.comments("e1", "2026-12-21T18:00").test {
                assertIs<LoadState.Loading>(awaitItem())
                assertEquals("c1", assertIs<LoadState.Content<List<Comment>>>(awaitItem()).data.single().id)
            }
            assertEquals("/api/v1/calendar/events/e1/comments", server.lastRequest.url.encodedPath)
            assertEquals("2026-12-21T18:00", server.lastRequest.url.parameters["occurrence"])

            repository.addComment("e1", "2026-12-21T18:00", "Thanks")

            assertEquals(HttpMethod.Post, server.lastRequest.method)
            assertEquals("/api/v1/calendar/events/e1/comments", server.lastRequest.url.encodedPath)
            assertEquals("2026-12-21T18:00", server.lastRequest.url.parameters["occurrence"])
            assertJson("""{"body":"Thanks"}""", server.lastBody)

            repository.deleteComment("e1", "2026-12-21T18:00", "c1")

            assertEquals(HttpMethod.Delete, server.lastRequest.method)
            assertEquals("/api/v1/calendar/events/e1/comments/c1", server.lastRequest.url.encodedPath)
            assertEquals(
                emptySet(),
                server.lastRequest.url.parameters
                    .names(),
            )
        }

    @Test
    fun anUnknownMentionStaysTheProblemTheCommentsScreenReads() =
        runTest {
            server.problem = problem("/problems/unknown-mention")

            val refused = assertFailsWith<ApiProblemException> { repository.addComment("e1", null, "Hi <@gone>") }

            assertEquals("/problems/unknown-mention", refused.problem.type)
        }

    @Test
    fun turningTheFeedOffAndSettingItWhoItShowsSendTheirRoutes() =
        runTest {
            repository.turnOffFeed()

            assertEquals(HttpMethod.Delete, server.lastRequest.method)
            assertEquals("/api/v1/calendar/feed-link", server.lastRequest.url.encodedPath)
            repository.feedLink.test { assertNull(assertIs<LoadState.Content<CalendarFeedLink?>>(awaitItem()).data) }

            val link = repository.setFeedLink(onlyTakingPart = true)

            assertEquals(HttpMethod.Patch, server.lastRequest.method)
            assertEquals("/api/v1/calendar/feed-link", server.lastRequest.url.encodedPath)
            assertJson("""{"onlyTakingPart":true}""", server.lastBody)
            assertEquals(CalendarFeedLink(true, Instant.parse("2026-12-21T12:00:00Z"), lastFetchedAt = null), link)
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
