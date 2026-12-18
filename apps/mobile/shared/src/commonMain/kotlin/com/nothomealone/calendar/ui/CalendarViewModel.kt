package com.nothomealone.calendar.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.SessionState
import com.nothomealone.calendar.data.CalendarItem
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.OccurrenceRange
import com.nothomealone.calendar.view.CalendarView
import com.nothomealone.calendar.view.FamilyTimeChoice
import com.nothomealone.calendar.view.MemberFilter
import com.nothomealone.calendar.view.ShownTimeZone
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.ViewRange
import com.nothomealone.calendar.view.memberColoursOf
import com.nothomealone.calendar.view.occurrenceRangeOf
import com.nothomealone.calendar.view.pickableMembers
import com.nothomealone.calendar.view.shownTimeZoneOf
import com.nothomealone.calendar.view.stepDate
import com.nothomealone.calendar.view.viewEventsOf
import com.nothomealone.calendar.view.visibleRange
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.time.todayIn
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.scan
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Clock

/**
 * The calendar's root (design 10.1 to 10.5): the view and the day, kept on this phone with the member filter and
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
    clock: Clock,
    deviceZone: TimeZone,
) : ViewModel() {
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

    private val items: Flow<LoadState<List<CalendarItem>>?> =
        shown
            .map { it.occurrenceRange }
            .distinctUntilChanged()
            .flatMapLatest(repository::occurrences)
            .scan(null) { last: LoadState<List<CalendarItem>>?, next -> keptWhileLoading(last, next) }

    private val members: Flow<List<Member>> = membersRepository.members.map { (it as? LoadState.Content)?.data.orEmpty() }

    val uiState: StateFlow<CalendarUiState> =
        combine(shown, items, members, permissions) { now, loaded, family, calendarPermissions ->
            val colours = memberColoursOf(family)
            CalendarUiState(
                view = now.choices.view,
                date = now.date,
                today = now.today,
                range = visibleRange(now.choices.view, now.date),
                zone = now.zone,
                events =
                    (loaded ?: LoadState.Loading).mapContent { items ->
                        viewEventsOf(now.choices.filter.applyTo(items), now.zone.shown, colours)
                    },
                members = pickableMembers(family),
                filter = now.choices.filter,
                takingPart = now.choices.takingPart,
                permissions = calendarPermissions,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), CalendarUiState())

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

    /** "Show family time" on the time-zone bar, or back to the phone's, for every calendar screen while the app runs. */
    fun onFamilyTimeChange(chosen: Boolean) = familyTime.choose(chosen)

    private fun save(write: suspend () -> Unit) {
        viewModelScope.launch { write() }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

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

/** A range's load as the views show it: the last range's events stay while the next one loads. */
private fun <T> keptWhileLoading(
    last: LoadState<T>?,
    next: LoadState<T>,
): LoadState<T> = if (next == LoadState.Loading && last is LoadState.Content) last else next

data class CalendarUiState(
    val view: CalendarView = CalendarView.Default,
    /** The picked day: the Month view's ringed day, the Week view's week, the Day view's day, the List's month. */
    val date: LocalDate = LocalDate(1970, 1, 1),
    /** Today in the shown zone. */
    val today: LocalDate = date,
    val range: ViewRange = ViewRange(date, date),
    val zone: ShownTimeZone = ShownTimeZone(device = TimeZone.UTC, family = null),
    /** The range's items, filtered, on the shown zone's wall clock. */
    val events: LoadState<List<ViewEvent>> = LoadState.Loading,
    /** The members the filter offers, in family order. */
    val members: List<Member> = emptyList(),
    val filter: MemberFilter = MemberFilter.ShowAll,
    val takingPart: Boolean = false,
    val permissions: CalendarPermissions = CalendarPermissions.None,
) {
    /** Whether a filter is on, so the people action carries a dot. */
    val filterOn: Boolean get() = !filter.showsAll || takingPart

    internal val occurrenceRange: OccurrenceRange get() = occurrenceRangeOf(view, date, zone.shown, takingPart)
}
