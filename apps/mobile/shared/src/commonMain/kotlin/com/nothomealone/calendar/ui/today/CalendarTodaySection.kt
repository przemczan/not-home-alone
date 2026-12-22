package com.nothomealone.calendar.ui.today

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.calendar.CalendarModuleEntry
import com.nothomealone.calendar.UpcomingBirthdaysRoute
import com.nothomealone.calendar.data.UpcomingBirthday
import com.nothomealone.calendar.ui.components.birthdayName
import com.nothomealone.calendar.ui.components.birthdayTag
import com.nothomealone.calendar.ui.components.eventColour
import com.nothomealone.calendar.ui.components.peopleAndPlace
import com.nothomealone.calendar.ui.components.viewEventStart
import com.nothomealone.calendar.ui.components.viewEventTitle
import com.nothomealone.calendar.ui.openMemberProfile
import com.nothomealone.calendar.view.AllDayItem
import com.nothomealone.calendar.view.BirthdayWhen
import com.nothomealone.calendar.view.CalendarToday
import com.nothomealone.calendar.view.NextEvent
import com.nothomealone.calendar.view.StartsIn
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.calendar.view.birthdayWhen
import com.nothomealone.members.Member
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.TodayOption
import com.nothomealone.modules.TodaySection
import com.nothomealone.modules.TodaySectionContent
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_all_day
import com.nothomealone.resources.calendar_birthdays_mobile_profile
import com.nothomealone.resources.calendar_birthdays_turns
import com.nothomealone.resources.calendar_birthdays_upcoming
import com.nothomealone.resources.calendar_today_mobile_birthday_in_days
import com.nothomealone.resources.calendar_today_mobile_birthday_tomorrow
import com.nothomealone.resources.calendar_today_mobile_in_hours
import com.nothomealone.resources.calendar_today_mobile_in_minutes
import com.nothomealone.resources.calendar_today_mobile_later
import com.nothomealone.resources.calendar_today_mobile_now
import com.nothomealone.resources.ic_cake
import com.nothomealone.resources.ic_calendar
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.memberColor
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarStackMember
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.LeadTime
import com.nothomealone.ui.components.NextEventCard
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SectionMoreRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.components.sectionRows
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * The calendar's part of Today, in the phone's zone: the next event on the card, what lasts all day with today's
 * birthdays, and the events later today; and "Upcoming birthdays" in Today's options.
 */
object CalendarTodaySection : TodaySection {
    override val order: Int = 1

    @Composable
    override fun content(
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
    ): TodaySectionContent {
        val viewModel: CalendarTodayViewModel = koinViewModel()
        val uiState by viewModel.uiState.collectAsStateWithLifecycle()
        return calendarTodayContent(uiState, navigator, onRetry = viewModel::refresh)
    }
}

/** The section as drawn from [uiState]: see [CalendarTodaySection]. */
@Composable
internal fun calendarTodayContent(
    uiState: CalendarTodayUiState,
    navigator: ShellNavigator,
    onRetry: suspend () -> Unit,
): TodaySectionContent {
    val shown = uiState.shown
    return TodaySectionContent(
        state = uiState.sectionState,
        onRetry = onRetry,
        first =
            if (shown?.next != null) {
                { NextEventToday(shown.next, shown.date, uiState.members, onOpen = navigator::openEvent) }
            } else {
                null
            },
        rows =
            if (shown != null && shown.hasRows) {
                {
                    CalendarTodayRows(
                        shown = shown,
                        members = uiState.members,
                        onOpenEvent = navigator::openEvent,
                        onOpenBirthday = { navigator.openBirthday(it, uiState.memberId) },
                    )
                }
            } else {
                null
            },
        options =
            listOf(
                TodayOption(
                    text = stringResource(Res.string.calendar_birthdays_upcoming),
                    icon = Res.drawable.ic_cake,
                    value = nextBirthdayText(uiState),
                    onClick = { navigator.push(UpcomingBirthdaysRoute) },
                ),
            ),
    )
}

private fun ShellNavigator.openEvent(event: ViewEvent) {
    when (val target = event.target) {
        is ViewTarget.Event -> openLink(CalendarModuleEntry.linkTo(target))
        is ViewTarget.Profile -> openModule(ModuleKeys.CALENDAR)
    }
}

/** A profile birthday opens its member, a Birthday event its sheet. */
private fun ShellNavigator.openBirthday(
    birthday: UpcomingBirthday,
    signedInId: String?,
) {
    when (birthday) {
        is UpcomingBirthday.Profile -> openMemberProfile(this, birthday.memberId, signedInId)
        is UpcomingBirthday.Event -> openLink(CalendarModuleEntry.linkTo(ViewTarget.Event(birthday.eventId, birthday.occurrence)))
    }
}

@Composable
private fun NextEventToday(
    next: NextEvent,
    today: LocalDate,
    members: Map<String, Member>,
    onOpen: (ViewEvent) -> Unit,
) {
    val event = next.event
    NextEventCard(
        startsIn = startsInText(next.startsIn),
        title = viewEventTitle(event),
        details = listOfNotNull(viewEventStart(event, today), event.place.ifBlank { null }).joinToString(" · "),
        members =
            event.participantIds.mapNotNull(members::get).map { member ->
                AvatarStackMember(member.displayName, memberColor(member.colour), member.avatarUrl)
            },
        onClick = { onOpen(event) },
        modifier = Modifier.testTag("today-next-event"),
    )
}

/** "Now", "In 49 minutes" or "In 2 hours". */
@Composable
private fun startsInText(startsIn: StartsIn): String =
    when (startsIn) {
        StartsIn.Now -> stringResource(Res.string.calendar_today_mobile_now)
        is StartsIn.Minutes -> pluralStringResource(Res.plurals.calendar_today_mobile_in_minutes, startsIn.minutes, startsIn.minutes)
        is StartsIn.Hours -> pluralStringResource(Res.plurals.calendar_today_mobile_in_hours, startsIn.hours, startsIn.hours)
    }

/** "Ola in 4 days", the nearest birthday ahead; null when the week has none. */
@Composable
private fun nextBirthdayText(uiState: CalendarTodayUiState): String? {
    val birthday = uiState.nextBirthday ?: return null
    val today = uiState.now?.date ?: return null
    val name = birthdayName(birthday)
    return when (val whenItIs = birthdayWhen(birthday.date, today)) {
        // Today's own is in the rows, never the next one.
        BirthdayWhen.Today -> {
            null
        }

        BirthdayWhen.Tomorrow -> {
            stringResource(Res.string.calendar_today_mobile_birthday_tomorrow, name)
        }

        is BirthdayWhen.Later -> {
            pluralStringResource(Res.plurals.calendar_today_mobile_birthday_in_days, whenItIs.inDays, name, whenItIs.inDays)
        }
    }
}

/** What lasts all day, then the events after the one on the card. */
@Composable
private fun CalendarTodayRows(
    shown: CalendarToday,
    members: Map<String, Member>,
    onOpenEvent: (ViewEvent) -> Unit,
    onOpenBirthday: (UpcomingBirthday) -> Unit,
) {
    FoldedSection(stringResource(Res.string.calendar_all_day), shown.allDay, keyOf = ::allDayKey) { item ->
        when (item) {
            is AllDayItem.Birthday -> BirthdayTodayRow(item.birthday, members, onOpenBirthday)
            is AllDayItem.Event -> AllDayEventRow(item.event, members, onOpenEvent)
        }
    }
    FoldedSection(stringResource(Res.string.calendar_today_mobile_later), shown.later, keyOf = ViewEvent::key) { event ->
        LaterEventRow(event, shown.date, members, onOpenEvent)
    }
}

private fun allDayKey(item: AllDayItem): String =
    when (item) {
        is AllDayItem.Birthday -> birthdayTag(item.birthday)
        is AllDayItem.Event -> item.event.key
    }

/** A title over its [items], folded after the first rows until the member asks for the rest; nothing for none. */
@Composable
private fun <T> FoldedSection(
    title: String,
    items: List<T>,
    keyOf: (T) -> String,
    row: @Composable (T) -> Unit,
) {
    if (items.isEmpty()) return
    var expanded by rememberSaveable { mutableStateOf(false) }
    val rows = items.sectionRows(expanded)
    SectionTitle(title)
    rows.forEach { item -> key(keyOf(item)) { row(item) } }
    if (rows.size < items.size) {
        SectionMoreRow(hidden = items.size - rows.size, section = title, onClick = { expanded = true })
    }
}

@Composable
private fun BirthdayTodayRow(
    birthday: UpcomingBirthday,
    members: Map<String, Member>,
    onOpen: (UpcomingBirthday) -> Unit,
) {
    val name = birthdayName(birthday)
    ScreenRow(
        title = if (birthday is UpcomingBirthday.Profile) stringResource(Res.string.calendar_birthdays_mobile_profile, name) else name,
        supporting = birthday.turns?.let { pluralStringResource(Res.plurals.calendar_birthdays_turns, it, it) },
        lead = {
            when (birthday) {
                is UpcomingBirthday.Profile -> {
                    val member = members[birthday.memberId]
                    Avatar(name = name, color = memberColor(member?.colour), photoUrl = member?.avatarUrl)
                }

                is UpcomingBirthday.Event -> {
                    LeadTile(Res.drawable.ic_cake, accent = true)
                }
            }
        },
        onClick = { onOpen(birthday) },
        modifier = Modifier.testTag(birthdayTag(birthday)),
    )
}

@Composable
private fun AllDayEventRow(
    event: ViewEvent,
    members: Map<String, Member>,
    onOpen: (ViewEvent) -> Unit,
) {
    ScreenRow(
        title = viewEventTitle(event),
        supporting = peopleAndPlace(event, members).ifEmpty { null },
        lead = { LeadTile(Res.drawable.ic_calendar) },
        bar = eventColour(event.colour).color,
        onClick = { onOpen(event) },
        modifier = Modifier.testTag("calendar-event-${event.key}"),
    )
}

@Composable
private fun LaterEventRow(
    event: ViewEvent,
    today: LocalDate,
    members: Map<String, Member>,
    onOpen: (ViewEvent) -> Unit,
) {
    ScreenRow(
        title = viewEventTitle(event),
        supporting = peopleAndPlace(event, members).ifEmpty { null },
        lead = { LeadTime(start = viewEventStart(event, today), end = clockText(event.end.time).takeIf { event.end > event.start }) },
        bar = eventColour(event.colour).color,
        onClick = { onOpen(event) },
        modifier = Modifier.testTag("calendar-event-${event.key}"),
    )
}
