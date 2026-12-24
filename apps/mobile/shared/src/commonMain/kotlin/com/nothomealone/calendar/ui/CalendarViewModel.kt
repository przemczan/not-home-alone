package com.nothomealone.calendar.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.SessionState
import com.nothomealone.calendar.data.CalendarItem
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.OccurrenceRange
import com.nothomealone.calendar.data.OutsideCalendar
import com.nothomealone.calendar.data.UpcomingBirthday
import com.nothomealone.calendar.data.createEventOn
import com.nothomealone.calendar.view.CalendarView
import com.nothomealone.calendar.view.FamilyTimeChoice
import com.nothomealone.calendar.view.MemberFilter
import com.nothomealone.calendar.view.ShownTimeZone
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.ViewRange
import com.nothomealone.calendar.view.birthdayYearFrom
import com.nothomealone.calendar.view.memberColoursOf
import com.nothomealone.calendar.view.occurrenceRangeOf
import com.nothomealone.calendar.view.pickableMembers
import com.nothomealone.calendar.view.shownTimeZoneOf
import com.nothomealone.calendar.view.stepDate
import com.nothomealone.calendar.view.viewEventsOf
import com.nothomealone.calendar.view.visibleRange
import com.nothomealone.calendar.view.wallClockIn
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.states.OfflineState
import com.nothomealone.time.todayIn
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.scan
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Clock

/**
 * The calendar's root: the view and the day, kept on this phone with the member filter and
 * "Only events I take part in" ([DevicePreferences]); the zone times show in ([ShownTimeZone]); and the occurrences
 * of the days the view shows, loaded in that zone, filtered and drawn in the members' colours. While another
 * range loads, the last one's events stay in sight. Today follows [todayIn], so it moves on at midnight.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class CalendarViewModel(
    private val repository: CalendarRepository,
    membersRepository: MembersRepository,
    session: StateFlow<SessionState>,
    permissions: Flow<CalendarPermissions>,
    private val preferences: DevicePreferences,
    private val familyTime: FamilyTimeChoice,
    private val clock: Clock,
    deviceZone: TimeZone,
    offlineState: OfflineState,
) : ViewModel() {
    private val noticesChannel = Channel<CalendarNotice>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<CalendarNotice> = noticesChannel.receiveAsFlow()

    private val zone: Flow<ShownTimeZone> =
        combine(session, familyTime.chosen) { state, chosen -> shownTimeZoneOf(state, deviceZone, chosen) }.distinctUntilChanged()

    private val today: Flow<LocalDate> = zone.map { it.shown }.distinctUntilChanged().flatMapLatest { todayIn(it, clock) }

    private val choices: StateFlow<CalendarChoices?> =
        combine(
            preferences.calendarView,
            preferences.calendarDate,
            preferences.calendarMembers,
            preferences.calendarTakingPart,
        ) { view, date, members, takingPart ->
            CalendarChoices(
                view = calendarViewOf(view),
                date = keptDateOf(date),
                filter = MemberFilter(members),
                takingPart = takingPart,
            )
        }.stateIn(viewModelScope, SharingStarted.Eagerly, null)

    /**
     * What the views show and load, once the choices kept are read: the view, the day picked or today when none
     * was, and the zone.
     */
    private val shown: Flow<Shown> =
        combine(choices.filterNotNull(), today, zone) { kept, todayDate, shownZone ->
            Shown(choices = kept, date = kept.date ?: todayDate, today = todayDate, zone = shownZone)
        }.distinctUntilChanged()

    private val items: Flow<RangeItems?> =
        shown
            .map { it.occurrenceRange }
            .distinctUntilChanged()
            .flatMapLatest { range -> repository.occurrences(range).map { RangeItems(range, it) } }
            .scan(null) { last: RangeItems?, next -> keptWhileLoading(last, next) }

    private val members: Flow<List<Member>> = membersRepository.members.map { (it as? LoadState.Content)?.data.orEmpty() }

    /** The outside calendars, whose names and colours mark their events. */
    private val outsideCalendars: Flow<List<OutsideCalendar>> =
        repository.outsideCalendars.map { (it as? LoadState.Content)?.data.orEmpty() }

    val uiState: StateFlow<CalendarUiState> =
        combine(
            shown,
            items,
            combine(members, outsideCalendars, ::Pair),
            permissions,
            offlineState.offline.map { it != null },
        ) { now, loaded, (family, calendars), calendarPermissions, offline ->
            val colours = memberColoursOf(family)
            val offered = pickableMembers(family)
            val filter = now.choices.filter.among(offered)
            CalendarUiState(
                view = now.choices.view,
                date = now.date,
                today = now.today,
                range = visibleRange(now.choices.view, now.date),
                zone = now.zone,
                events =
                    (loaded?.items ?: LoadState.Loading).mapContent { items ->
                        viewEventsOf(filter.applyTo(items), now.zone.shown, colours, calendars)
                    },
                daysLoading = loaded != null && !loaded.range.sameDaysAs(now.occurrenceRange),
                members = offered,
                filter = filter,
                takingPart = now.choices.takingPart,
                permissions = calendarPermissions,
                offline = offline,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), CalendarUiState())

    /** The birthdays of the 12 months from today, as Upcoming birthdays loads them. */
    private val birthdays: Flow<List<UpcomingBirthday>> =
        today
            .flatMapLatest { day -> birthdayYearFrom(day).let { repository.upcomingBirthdays(it.from, it.to) } }
            .map { (it as? LoadState.Content)?.data.orEmpty() }

    /** What the options say beside the screens they open; loaded while the options show. */
    val options: StateFlow<CalendarOptions> =
        combine(
            birthdays,
            repository.reminderSettings,
            repository.feedLink,
            repository.outsideCalendars,
        ) { ahead, reminders, link, outside ->
            CalendarOptions(
                nextBirthday = ahead.firstOrNull(),
                reminders = (reminders as? LoadState.Content)?.data,
                phoneCalendar = (link as? LoadState.Content)?.let { it.data != null },
                outsideCalendars = (outside as? LoadState.Content)?.data?.size,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), CalendarOptions())

    private val findText = MutableStateFlow("")

    /** What the server finds for the text typed, once the member stops typing. */
    private val foundOnServer: Flow<ServerSearch> =
        findText.flatMapLatest { text ->
            if (text.isEmpty()) {
                flowOf(ServerSearch(text))
            } else {
                flow {
                    emit(ServerSearch(text, state = SearchState.Searching))
                    delay(TYPING_PAUSE_MILLIS)
                    emit(searchServer(text))
                }
            }
        }

    /**
     * What the dock's field finds: the events and profile birthdays the phone holds at once, whosever they are, then
     * those only the server has. A repeating event shows once.
     */
    val found: StateFlow<EventsFound> =
        combine(foundOnServer, items, birthdays, shown, members) { search, loaded, ahead, now, family ->
            val held = (loaded?.items as? LoadState.Content)?.data.orEmpty()
            val profiles =
                ahead.filterIsInstance<UpcomingBirthday.Profile>().map {
                    CalendarItem.ProfileBirthday(it.memberId, it.memberId, it.displayName, it.date, it.turns)
                }
            val zone = now.zone.shown
            val colours = memberColoursOf(family)
            EventsFound(
                text = search.text,
                events =
                    foundEvents(
                        text = search.text,
                        onPhone = viewEventsOf(profiles + held, zone, colours),
                        onServer = viewEventsOf(search.events, zone, colours),
                        now = wallClockIn(clock.now(), zone),
                    ),
                server = search.state,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), EventsFound())

    private suspend fun searchServer(text: String): ServerSearch =
        try {
            ServerSearch(text, repository.findEvents(text).events)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            ServerSearch(text, state = SearchState.Failed)
        }

    /** The dock's field now holds [text]. */
    fun onFind(text: String) {
        findText.value = text.trim()
    }

    /** Makes [title], as typed in the dock's field, an event all of the picked day. */
    fun onAdd(title: String) {
        val state = uiState.value
        viewModelScope.launch {
            val notice =
                try {
                    CalendarNotice.Added(repository.createEventOn(state.date, title, clock.now(), state.zone.shown).title, state.date)
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    CalendarNotice.NotAdded(title)
                }
            noticesChannel.send(notice)
        }
    }

    fun onViewChange(view: CalendarView) = save { preferences.setCalendarView(view.name) }

    /** Picks [date]; on the Month view it also lists the day's events under the grid. */
    fun onDatePick(date: LocalDate) = save { preferences.setCalendarDate(date.toString()) }

    /** Opens [date] on the Day view, as a day's header on the Week view does. */
    fun onOpenDay(date: LocalDate) =
        save {
            preferences.setCalendarDate(date.toString())
            preferences.setCalendarView(CalendarView.Day.name)
        }

    /**
     * The arrows and a swipe: [steps] days, weeks or months on, back when negative, from the day as kept, so a
     * quick second step starts where the first one went.
     */
    fun onStep(steps: Int) =
        save {
            val todayDate = today.first()
            preferences.moveCalendarDate { view, date ->
                stepDate(calendarViewOf(view), keptDateOf(date) ?: todayDate, steps).toString()
            }
        }

    fun onToday() = onDatePick(uiState.value.today)

    /** Pull to refresh and "Try again": the shown range's occurrences again. */
    suspend fun refresh() = repository.refreshOccurrences(uiState.value.occurrenceRange)

    /** Ticks [memberId] in the filter, or unticks them, on the members as kept, so quick ticks each count. */
    fun onToggleMember(memberId: String) = save { preferences.changeCalendarMembers { MemberFilter(it).toggled(memberId).picked } }

    /** "Show all": nobody ticked, and every event, not only those the member takes part in. */
    fun onShowAll() = save { preferences.clearCalendarFilters() }

    fun onTakingPartChange(takingPart: Boolean) = save { preferences.setCalendarTakingPart(takingPart) }

    /** "Show family time" in the options, or back to the phone's, for every calendar screen while the app runs. */
    fun onFamilyTimeChange(chosen: Boolean) = familyTime.choose(chosen)

    private fun save(write: suspend () -> Unit) {
        viewModelScope.launch { write() }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
        const val TYPING_PAUSE_MILLIS = 300L
    }
}

/** What the server answered for [text]; [state] says whether it has. */
private data class ServerSearch(
    val text: String,
    val events: List<CalendarItem.Occurrence> = emptyList(),
    val state: SearchState = SearchState.Done,
)

/** The view kept on the phone, or the default for none or one no longer known. */
private fun calendarViewOf(kept: String?): CalendarView = CalendarView.entries.firstOrNull { it.name == kept } ?: CalendarView.Default

/** The day kept on the phone; null for none or one that isn't a date. */
private fun keptDateOf(kept: String?): LocalDate? = kept?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

/** The choices kept on the phone; [date] is null until the member picks one, which shows today. */
private data class CalendarChoices(
    val view: CalendarView,
    val date: LocalDate?,
    val filter: MemberFilter,
    val takingPart: Boolean,
)

private data class Shown(
    val choices: CalendarChoices,
    val date: LocalDate,
    val today: LocalDate,
    val zone: ShownTimeZone,
) {
    val occurrenceRange: OccurrenceRange get() = occurrenceRangeOf(choices.view, date, zone.shown, choices.takingPart)
}

/** What is loaded, and the [range] it is for. */
private data class RangeItems(
    val range: OccurrenceRange,
    val items: LoadState<List<CalendarItem>>,
)

private fun OccurrenceRange.sameDaysAs(other: OccurrenceRange): Boolean = from == other.from && to == other.to

/** A range's load as the views show it: the last range's events stay while the next one loads. */
private fun keptWhileLoading(
    last: RangeItems?,
    next: RangeItems,
): RangeItems = if (next.items == LoadState.Loading && last != null && last.items is LoadState.Content) last else next

data class CalendarUiState(
    val view: CalendarView = CalendarView.Default,
    /** The picked day: the Month view's ringed day, the Agenda's and the Week view's week, the Day view's day. */
    val date: LocalDate = LocalDate(1970, 1, 1),
    /** Today in the shown zone. */
    val today: LocalDate = date,
    val range: ViewRange = ViewRange(date, date),
    val zone: ShownTimeZone = ShownTimeZone(device = TimeZone.UTC, family = null),
    /** The range's items, filtered, on the shown zone's wall clock. */
    val events: LoadState<List<ViewEvent>> = LoadState.Loading,
    /** [events] are still those of the days shown before, while the range's own load. */
    val daysLoading: Boolean = false,
    /** The members the filter offers, in family order. */
    val members: List<Member> = emptyList(),
    val filter: MemberFilter = MemberFilter.ShowAll,
    val takingPart: Boolean = false,
    val permissions: CalendarPermissions = CalendarPermissions.None,
    /** The phone is offline. */
    val offline: Boolean = false,
) {
    /** Whether the events shown are only some members' or only the member's own. */
    val filterOn: Boolean get() = !filter.showsAll || takingPart

    internal val occurrenceRange: OccurrenceRange get() = occurrenceRangeOf(view, date, zone.shown, takingPart)
}
