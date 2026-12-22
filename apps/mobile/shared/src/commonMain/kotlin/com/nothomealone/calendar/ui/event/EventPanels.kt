package com.nothomealone.calendar.ui.event

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.ui.comments.EventCommentsViewModel
import com.nothomealone.calendar.ui.components.eventStartDay
import com.nothomealone.calendar.ui.components.eventWhenLine
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.calendar.view.asksScope
import com.nothomealone.calendar.view.deleteScopes
import com.nothomealone.calendar.view.wallClockIn
import com.nothomealone.comments.CommentsViewModel
import com.nothomealone.comments.commentsPanel
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.StoredLink
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.notifications.shortWeekday
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_event_action_failed
import com.nothomealone.resources.calendar_event_already_shared
import com.nothomealone.resources.calendar_event_delete_confirm
import com.nothomealone.resources.calendar_event_forbidden
import com.nothomealone.resources.calendar_event_mobile_no_maps_app
import com.nothomealone.resources.calendar_event_not_found
import com.nothomealone.resources.calendar_event_panel_delete_text
import com.nothomealone.resources.calendar_event_panel_delete_text_private
import com.nothomealone.resources.calendar_event_panel_delete_title
import com.nothomealone.resources.calendar_event_panel_deleted
import com.nothomealone.resources.calendar_form_panel_saved
import com.nothomealone.resources.calendar_reminders_mine_save_failed
import com.nothomealone.resources.calendar_screens_added
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.shell.itemactions.rememberItemActions
import com.nothomealone.shell.rememberOwnViewModelStoreOwner
import com.nothomealone.text.shortMonthName
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LocalDesignSurface
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.questionPanel
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Clock

/** What is open over an event's own panel. */
internal enum class EventSubPanel { Options, Delete, Reminders, Comments }

/** Which of a screen's event panels is open: an event's with what opened over it, the form, or neither. */
@Stable
class EventPanelsState(
    opened: ViewTarget.Event? = null,
    form: EventFormRequest? = null,
) {
    var opened: ViewTarget.Event? by mutableStateOf(opened)
        private set
    var form: EventFormRequest? by mutableStateOf(form)
        private set

    /** What is open over the event; null for the event itself. */
    internal var over: EventSubPanel? by mutableStateOf(null)

    /** Opens [event]'s panel. */
    fun open(event: ViewTarget.Event) {
        opened = event
        over = null
    }

    /** Opens the form for [request]. The event it was opened from waits under it, so Back returns there. */
    fun startForm(request: EventFormRequest) {
        form = request
        over = null
    }

    internal fun closeEvent() {
        opened = null
        over = null
    }

    internal fun closeForm() {
        form = null
    }

    /** The form gives way to the event it saved. */
    internal fun showSaved(event: CalendarEvent) {
        closeForm()
        open(ViewTarget.Event(event.id, event.occurrence))
    }
}

/**
 * The panels' state, the event open saved, so its panel is open again when the member comes back to the screen. The
 * [form] it starts with, as on Today, starts again unless an event was open.
 */
@Composable
fun rememberEventPanelsState(
    opened: ViewTarget.Event? = null,
    form: EventFormRequest? = null,
): EventPanelsState = rememberSaveable(saver = eventPanelsSaver(form)) { EventPanelsState(opened, form) }

/** The event open, as its id and occurrence key, "" for none: an occurrence key is never empty. */
private fun eventPanelsSaver(form: EventFormRequest?): Saver<EventPanelsState, List<String>> =
    Saver(
        save = { state -> state.opened?.let { listOf(it.eventId, it.occurrence.orEmpty()) } ?: emptyList() },
        restore = { saved ->
            if (saved.size == 2) {
                EventPanelsState(ViewTarget.Event(saved[0], saved[1].ifEmpty { null }))
            } else {
                EventPanelsState(form = form)
            }
        },
    )

/**
 * The panel for a screen's dock while an event or the form is open through [state] (designs 10.6 to 10.8), or null:
 * the form ([eventFormPanel]), whose save opens the event saved, or the event, its options, the question before
 * deleting it, the member's own reminders on it or its comments. Back closes one of them at a time. The event's view
 * models live as long as it is open, so one opened again starts afresh.
 *
 * [onAllClosed] follows once the last of them closed.
 */
@Composable
fun eventPanel(
    state: EventPanelsState,
    shownZone: TimeZone,
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
    onAllClosed: () -> Unit = {},
): DockPanel? {
    // The screen's: what is said outlives the panel, and on Today this whole call, which ends as the last one closes.
    val scope = LocalLifecycleOwner.current.lifecycleScope
    val form = state.form
    if (form != null) {
        return eventFormPanel(
            request = form,
            shownZone = shownZone,
            snackbar = snackbar,
            onClose = {
                state.closeForm()
                if (state.opened == null) onAllClosed()
            },
            onSaved = { event ->
                state.showSaved(event)
                scope.launch { savedText(form, event, shownZone)?.let { snackbar.show(it) } }
            },
        )
    }
    val opened = state.opened ?: return null
    val owner = rememberOwnViewModelStoreOwner(opened)
    return openedEventPanel(
        state = state,
        viewModel = koinViewModel(viewModelStoreOwner = owner) { parametersOf(opened.eventId, opened.occurrence) },
        comments = {
            val event: EventCommentsViewModel =
                koinViewModel(viewModelStoreOwner = owner) { parametersOf(opened.eventId, opened.occurrence) }
            koinViewModel(viewModelStoreOwner = owner) { parametersOf(event.source) }
        },
        shownZone = shownZone,
        navigator = navigator,
        snackbar = snackbar,
        onDeleted = { event ->
            scope.launch { snackbar.show(getString(Res.string.calendar_event_panel_deleted, event.title)) }
        },
        onAllClosed = onAllClosed,
    )
}

/** What a save says: where a new event went, or that the change was kept; nothing when nothing changed. */
internal suspend fun savedText(
    form: EventFormRequest,
    event: CalendarEvent,
    shownZone: TimeZone,
): String? {
    if (form is EventFormRequest.Edit) {
        return if (event == form.event) null else getString(Res.string.calendar_form_panel_saved, event.title)
    }
    val day = eventStartDay(event, shownZone)
    val year = " ${day.year}".takeUnless { day.year == wallClockIn(Clock.System.now(), shownZone).year }.orEmpty()
    val shownDay = "${getString(shortWeekday(day.dayOfWeek))} ${day.day} ${getString(shortMonthName(day.month))}$year"
    return getString(Res.string.calendar_screens_added, event.title, shownDay)
}

/** A sheet of the old design, though what opens it stands in the new design's dock. */
@Composable
private fun OldDesign(content: @Composable () -> Unit) = CompositionLocalProvider(LocalDesignSurface provides null, content = content)

/** The panel open for the event of [viewModel], whose [comments] are made once they open. */
@Composable
internal fun openedEventPanel(
    state: EventPanelsState,
    viewModel: EventViewModel,
    comments: @Composable () -> CommentsViewModel,
    shownZone: TimeZone,
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
    onDeleted: (CalendarEvent) -> Unit = {},
    onAllClosed: () -> Unit = {},
    itemActionRouter: ItemActionRouter = koinInject(),
    clock: Clock = Clock.System,
): DockPanel? {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val event = (uiState.event as? LoadState.Content)?.data
    val itemActions = event?.let { rememberEventItemActions(it, shownZone, navigator, snackbar, itemActionRouter) }
    OldDesign { itemActions?.OpenSheet() }
    EventNotices(viewModel, snackbar)

    fun close() {
        state.closeEvent()
        onAllClosed()
    }
    val currentOnGone by rememberUpdatedState {
        event?.let(onDeleted)
        close()
    }
    LaunchedEffect(viewModel) { viewModel.deleted.collect { currentOnGone() } }

    val back = { state.over = null }
    val reminders = (uiState.reminders as? LoadState.Content)?.data
    return when (state.over.takeIf { event != null && (it != EventSubPanel.Reminders || reminders != null) }) {
        null -> {
            eventDetailsPanel(
                eventId = viewModel.eventId,
                uiState = uiState,
                shownZone = shownZone,
                hasOptions = event != null && hasOptions(event, uiState.permissions, itemActions),
                actions =
                    EventPanelActions(
                        onClose = ::close,
                        onEdit = { state.startForm(EventFormRequest.Edit(it)) },
                        onOpenPlace = viewModel::onOpenPlace,
                        onOpenLink = navigator::openLink,
                        onRefresh = viewModel::refresh,
                        onOpen = { state.over = it },
                    ),
            )
        }

        EventSubPanel.Options -> {
            eventOptionsPanel(
                event = checkNotNull(event),
                uiState = uiState,
                itemActions = itemActions,
                onShare = {
                    back()
                    viewModel.onShare(event)
                },
                onEdit = { state.startForm(EventFormRequest.Edit(event)) },
                onOpen = { state.over = it },
                onClose = back,
            )
        }

        EventSubPanel.Delete -> {
            deletePanel(
                event = checkNotNull(event),
                shownZone = shownZone,
                viewModel = viewModel,
                busy = uiState.pending == EventAction.Delete,
                onClose = { state.over = EventSubPanel.Options },
            )
        }

        EventSubPanel.Reminders -> {
            eventRemindersPanel(
                reminders = checkNotNull(reminders),
                default = viewModel.defaultReminders.collectAsStateWithLifecycle().value,
                repeats = checkNotNull(event).repeat != null,
                onSave = { choices ->
                    back()
                    viewModel.onSetReminders(choices)
                },
                onUseDefault = {
                    back()
                    viewModel.onResetReminders()
                },
                onClose = back,
            )
        }

        EventSubPanel.Comments -> {
            commentsPanel(
                name = checkNotNull(event).title,
                viewModel = comments(),
                snackbar = snackbar,
                onClose = back,
                timeZone = shownZone,
                clock = clock,
            )
        }
    }
}

/** Deleting can't be undone, so it asks first: of a repeating event, which occurrences ([scopePanel]). */
@Composable
private fun deletePanel(
    event: CalendarEvent,
    shownZone: TimeZone,
    viewModel: EventViewModel,
    busy: Boolean,
    onClose: () -> Unit,
): DockPanel {
    if (asksScope(event)) {
        return scopePanel(
            action = ScopeAction.Delete,
            event = event,
            shownZone = shownZone,
            scopes = deleteScopes,
            onConfirm = { viewModel.onDelete(event, it) },
            onClose = onClose,
            busy = busy,
        )
    }
    return questionPanel(
        key = "event-delete",
        title = stringResource(Res.string.calendar_event_panel_delete_title, event.title),
        text =
            stringResource(
                if (event.private) {
                    Res.string.calendar_event_panel_delete_text_private
                } else {
                    Res.string.calendar_event_panel_delete_text
                },
            ),
        act = stringResource(Res.string.calendar_event_delete_confirm),
        onAct = { viewModel.onDelete(event, null) },
        onClose = onClose,
        busy = busy,
    )
}

/** Says each of [viewModel]'s notices on [snackbar]. */
@Composable
private fun EventNotices(
    viewModel: EventViewModel,
    snackbar: SnackbarHostState,
) {
    LaunchedEffect(viewModel, snackbar) {
        viewModel.uiState.map { it.notice }.filterNotNull().collect { notice ->
            viewModel.onNoticeShown()
            launch { snackbar.show(getString(noticeText(notice))) }
        }
    }
}

/**
 * The actions other modules offer on [event], under its title; none on a private event. A repeating event's
 * start with the opened occurrence's When in [shownZone], as on the web.
 */
@Composable
private fun rememberEventItemActions(
    event: CalendarEvent,
    shownZone: TimeZone,
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
    router: ItemActionRouter = koinInject(),
): ItemActions {
    val suggestedText = event.repeat?.let { eventWhenLine(event, shownZone) }
    return rememberItemActions(
        item = ActionItem(StoredLink(ModuleKeys.CALENDAR, event.id), event.title, suggestedText),
        private = event.private,
        navigator = navigator,
        snackbar = snackbar,
        router = router,
    )
}

/** [notice] in words. */
private fun noticeText(notice: EventNotice): StringResource =
    when (notice) {
        EventNotice.ActionFailed -> Res.string.calendar_event_action_failed
        EventNotice.Forbidden -> Res.string.calendar_event_forbidden
        EventNotice.NotFound -> Res.string.calendar_event_not_found
        EventNotice.AlreadyShared -> Res.string.calendar_event_already_shared
        EventNotice.NoMapsApp -> Res.string.calendar_event_mobile_no_maps_app
        EventNotice.RemindersFailed -> Res.string.calendar_reminders_mine_save_failed
    }
