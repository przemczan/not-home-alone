package com.nothomealone.calendar

import androidx.navigation.NavGraphBuilder
import com.nothomealone.auth.AuthRepository
import com.nothomealone.calendar.data.ApiCalendarRepository
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.CalendarQueries
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.calendarPermissionsOf
import com.nothomealone.calendar.ui.CalendarViewModel
import com.nothomealone.calendar.ui.birthdays.UpcomingBirthdaysViewModel
import com.nothomealone.calendar.ui.comments.EventCommentsViewModel
import com.nothomealone.calendar.ui.event.CalendarNewEvent
import com.nothomealone.calendar.ui.event.EventFormViewModel
import com.nothomealone.calendar.ui.event.EventViewModel
import com.nothomealone.calendar.ui.feed.CalendarFeedViewModel
import com.nothomealone.calendar.ui.justsayit.EventSuggestionSlot
import com.nothomealone.calendar.ui.outside.OutsideCalendarsViewModel
import com.nothomealone.calendar.ui.outside.OutsideEventViewModel
import com.nothomealone.calendar.ui.reminders.CalendarNotificationSettings
import com.nothomealone.calendar.ui.reminders.CalendarReminderSettingsViewModel
import com.nothomealone.calendar.ui.today.CalendarTodayAdding
import com.nothomealone.calendar.ui.today.CalendarTodaySection
import com.nothomealone.calendar.ui.today.CalendarTodayViewModel
import com.nothomealone.calendar.view.FamilyTimeChoice
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.links.AppLink
import com.nothomealone.live.LiveProtocol
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.NewEventSlot
import com.nothomealone.modules.NotificationSettingsSection
import com.nothomealone.modules.SuggestionSlot
import com.nothomealone.modules.TabPlace
import com.nothomealone.modules.TodayAdding
import com.nothomealone.modules.TodaySection
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_name
import com.nothomealone.resources.ic_calendar
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.time.familyTimeZoneNow
import io.ktor.http.encodeURLParameter
import kotlinx.coroutines.flow.Flow
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.module.Module
import org.koin.core.module.dsl.viewModel
import org.koin.core.module.dsl.viewModelOf
import org.koin.core.scope.Scope
import org.koin.dsl.bind
import org.koin.dsl.module

/** The calendar's live event types (packages/contracts/src/calendar/events.ts). */
object CalendarEvents {
    const val EVENT_CREATED = "calendar.event-created"
    const val EVENT_CHANGED = "calendar.event-changed"
    const val EVENT_DELETED = "calendar.event-deleted"
    const val EVENT_SHOWN = "calendar.event-shown"
    const val COMMENT_ADDED = "calendar.comment-added"
    const val COMMENT_DELETED = "calendar.comment-deleted"
    const val OUTSIDE_CALENDAR_CHANGED = "calendar.outside-calendar-changed"
}

/**
 * The calendar in the shell: its tab, its screens, its part of Today, its default reminders in Settings ›
 * Notifications, and what each live event loads again, as the web's calendar surface maps them. An event's change
 * can move any occurrence and any birthday, and change whether it is timed, so each one loads again every range,
 * birthday list, event and reminders shown; one nobody shows loads when next shown. A comment added or deleted
 * loads the comments shown again, and a change to an outside calendar the list of them and the occurrences.
 */
object CalendarModuleEntry : ModuleEntry {
    override val key: String = ModuleKeys.CALENDAR

    override val tab: ModuleTab = ModuleTab(Res.string.calendar_name, Res.drawable.ic_calendar, TabPlace.Bar, order = 2)

    override val rootRoute: Any = CalendarRoute

    override fun NavGraphBuilder.graph(navigator: ShellNavigator) = calendarGraph(navigator)

    override val todaySection: TodaySection = CalendarTodaySection

    override val todayAdding: TodayAdding = CalendarTodayAdding

    override val newEvent: NewEventSlot = CalendarNewEvent

    override val notificationSettings: NotificationSettingsSection = CalendarNotificationSettings { koinViewModel() }

    override val invalidations: Map<String, Set<String>> =
        listOf(
            CalendarEvents.EVENT_CREATED,
            CalendarEvents.EVENT_CHANGED,
            CalendarEvents.EVENT_DELETED,
            CalendarEvents.EVENT_SHOWN,
        ).associateWith {
            setOf(CalendarQueries.OCCURRENCES, CalendarQueries.BIRTHDAYS, CalendarQueries.EVENT, CalendarQueries.MY_REMINDERS)
        } +
            listOf(CalendarEvents.COMMENT_ADDED, CalendarEvents.COMMENT_DELETED).associateWith { setOf(CalendarQueries.COMMENTS) } +
            mapOf(
                CalendarEvents.OUTSIDE_CALENDAR_CHANGED to setOf(CalendarQueries.OUTSIDE_CALENDARS, CalendarQueries.OCCURRENCES),
                LiveProtocol.MODULE_SWITCHED to setOf(CalendarQueries.ROOT),
                LiveProtocol.PERMISSIONS_CHANGED to setOf(CalendarQueries.ROOT),
            )

    override val liveEvents: Set<String> = invalidations.keys - LiveProtocol.platformEvents.toSet()

    /** `/calendar/events/<id>?at=<key>` opens the event's panel; any other calendar page opens the calendar. */
    override fun routeForLink(link: AppLink): Any? {
        val (events, eventId) = link.segmentsAfter(webPath).takeIf { it.size == 2 }?.let { it[0] to it[1] } ?: return null
        if (events != EVENTS_PATH) return null
        return CalendarEventRoute(eventId, link.query[OCCURRENCE_QUERY]?.takeIf(String::isNotEmpty))
    }

    /** The link [routeForLink] opens [event] by. */
    fun linkTo(event: ViewTarget.Event): String =
        "$webPath/$EVENTS_PATH/${event.eventId}" + event.occurrence?.let { "?$OCCURRENCE_QUERY=${it.encodeURLParameter()}" }.orEmpty()

    private const val EVENTS_PATH = "events"
    private const val OCCURRENCE_QUERY = "at"
}

val calendarModule: Module =
    module {
        single { CalendarModuleEntry } bind ModuleEntry::class
        single<CalendarRepository> { ApiCalendarRepository(get(), get()) }
        // Each suggestion reads the family's zone as it is then.
        single { EventSuggestionSlot(get(), get(), familyZone = { familyTimeZoneNow().id }, get()) } bind SuggestionSlot::class
        // "Show family time", kept for every calendar screen while the app runs.
        single { FamilyTimeChoice() }
        viewModel {
            CalendarViewModel(
                get(),
                get(),
                get<AuthRepository>().session,
                calendarPermissions(),
                get(),
                get(),
                get(),
                deviceTimeZone(),
                get(),
            )
        }
        viewModel { CalendarTodayViewModel(get(), get(), calendarPermissions(), get(), deviceTimeZone()) }
        viewModelOf(::CalendarReminderSettingsViewModel)
        viewModel { UpcomingBirthdaysViewModel(get(), get(), calendarPermissions(), get(), deviceTimeZone(), get()) }
        viewModelOf(::CalendarFeedViewModel)
        // One event at one occurrence, by the panel's id and occurrence key (null when it doesn't repeat).
        viewModel { params -> EventViewModel(params[0], params[1], get(), get(), calendarPermissions(), get(), get()) }
        // Its comments, by the same id and occurrence key.
        viewModel { params -> EventCommentsViewModel(params[0], params[1], get(), get(), calendarPermissions()) }
        // The outside calendars, by the one to open at first, null for none.
        viewModel { params -> OutsideCalendarsViewModel(params[0], get(), calendarPermissions(), get(), get()) }
        // An outside event, by what opened it.
        viewModel { params -> OutsideEventViewModel(params.get(), get()) }
        // The form, by its request; a new event starts in the family's zone, the phone's while the family has none.
        viewModel { params -> EventFormViewModel(params.get(), get(), get(), formPermissions(), familyTimeZoneNow().id, get()) }
    }

// What is typed shows at once, even in a form that opens again before the modules load.
private fun Scope.formPermissions(): Flow<CalendarPermissions> =
    calendarPermissionsOf(get<AuthRepository>().session, get<EnabledModules>().permissionOf(ModuleKeys.CALENDAR))

private fun Scope.calendarPermissions(): Flow<CalendarPermissions> =
    calendarPermissionsOf(get<AuthRepository>().session, get<EnabledModules>().permissionOnceKnown(ModuleKeys.CALENDAR))
