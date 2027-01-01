package com.nothomealone.calendar

import com.nothomealone.auth.MemberRole
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.CalendarParticipant
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.EventParticipant
import com.nothomealone.calendar.ui.event.EventFormRequest
import com.nothomealone.calendar.ui.event.EventFormViewModel
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.members.MembersRepository
import com.nothomealone.members.SamplePerson
import com.nothomealone.modules.ModulePermission
import com.nothomealone.repeat.Repeat
import com.nothomealone.repeat.RepeatEnd
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.datetime.DayOfWeek
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * The family and events the calendar's screens are tested and recorded with: Anna (a Parent, the signed-in
 * member), Tomek, Jan and Ola; the family's zone is Warsaw and now is Monday 21 December 2026, 12:00 there.
 * The repository is [FakeCalendarRepository], whose [FakeCalendarRepository.participants] are [participants].
 */
object CalendarFixture {
    const val FAMILY_ZONE = "Europe/Warsaw"

    /** Monday 21 December 2026, 12:00 in Warsaw. */
    val NOW: Instant = Instant.parse("2026-12-21T11:00:00Z")

    val clock: Clock =
        object : Clock {
            override fun now(): Instant = NOW
        }

    val members: List<Member> =
        listOf(
            SamplePerson.Anna.member("m1"),
            SamplePerson.Tomek.member("m2"),
            SamplePerson.Jan.member("m3"),
            SamplePerson.Ola.member("m4"),
        )

    /** Everyone may take part, by display name. */
    val participants: List<CalendarParticipant> = members.map { CalendarParticipant(it.id, it.displayName) }

    fun member(
        id: String,
        name: String,
        colour: String,
    ): Member = Member(id = id, displayName = name, colour = colour, avatarUrl = null, state = MemberState.Active)

    /** [members] by id, as taking part in an event. */
    fun taking(vararg ids: String): List<EventParticipant> =
        ids.map { id -> EventParticipant(id, members.first { it.id == id }.displayName, removed = false) }

    /** Anna, a Parent with edit on the calendar. */
    val editor: CalendarPermissions =
        CalendarPermissions(memberId = "m1", role = MemberRole.Parent, isAdmin = false, permission = ModulePermission.Edit)

    /** Tomek, a Child who may only look. */
    val viewer: CalendarPermissions =
        CalendarPermissions(memberId = "m2", role = MemberRole.Child, isAdmin = false, permission = ModulePermission.View)

    /** Swimming every Tuesday at 16:30 at the Aquapark, Tomek and Ola taking part; the 22 December occurrence. */
    val swimming: CalendarEvent =
        FakeCalendarRepository.event(
            id = "swimming",
            occurrence = "2026-12-22T16:30",
            title = "Swimming",
            start = "2026-12-22T16:30",
            end = "2026-12-22T17:30",
            startsAt = Instant.parse("2026-12-22T15:30:00Z"),
            endsAt = Instant.parse("2026-12-22T16:30:00Z"),
            category = EventCategory.Sport,
            place = "Aquapark",
            description = "Ola's goggles are in the car. Pick her up at the side entrance.",
            participants = taking("m2", "m4"),
            repeat = Repeat.Weekly(interval = 1, weekdays = setOf(DayOfWeek.TUESDAY), ends = RepeatEnd.Never),
        )

    /** The dentist on Wednesday 23 December at 10:30, Anna alone; it doesn't repeat. */
    val dentist: CalendarEvent =
        FakeCalendarRepository.event(
            id = "dentist",
            title = "Dentist",
            start = "2026-12-23T10:30",
            end = "2026-12-23T11:30",
            startsAt = Instant.parse("2026-12-23T09:30:00Z"),
            endsAt = Instant.parse("2026-12-23T10:30:00Z"),
            category = EventCategory.Appointment,
            place = "Kwiatowa clinic",
            participants = taking("m1"),
        )

    /** Jan's birthday, all day on 28 December every year, born 2016. */
    val birthday: CalendarEvent =
        FakeCalendarRepository.event(
            id = "jan-birthday",
            occurrence = "2026-12-28",
            title = "Jan's birthday",
            allDay = true,
            start = "2026-12-28",
            end = "2026-12-28",
            timeZone = null,
            category = EventCategory.Birthday,
            participants = taking("m3"),
            repeat = Repeat.Yearly(interval = 1, ends = RepeatEnd.Never),
            birthYear = 2016,
        )

    /** A repository holding [event], with [participants] to choose from. */
    fun repository(event: CalendarEvent = swimming): FakeCalendarRepository =
        FakeCalendarRepository(event = event, participants = participants)

    /** The event form's view model for [request] over [repository], as Anna with [permissions]. */
    fun formViewModel(
        request: EventFormRequest,
        repository: FakeCalendarRepository = repository(),
        permissions: CalendarPermissions = editor,
    ): EventFormViewModel = EventFormViewModel(request, repository, FakeMembersRepository(), flowOf(permissions), FAMILY_ZONE, clock)
}

/** The family's members, loaded, as [CalendarFixture.members] unless given. */
class FakeMembersRepository(
    members: List<Member> = CalendarFixture.members,
) : MembersRepository {
    val membersState = MutableStateFlow<LoadState<List<Member>>>(LoadState.Content(members, FakeCalendarRepository.LOADED_AT))

    override val members: Flow<LoadState<List<Member>>> = membersState
}
