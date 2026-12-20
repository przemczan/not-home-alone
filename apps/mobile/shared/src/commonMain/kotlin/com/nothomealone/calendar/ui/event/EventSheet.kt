package com.nothomealone.calendar.ui.event

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.EventParticipant
import com.nothomealone.calendar.data.EventScope
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.ui.components.ScopeAction
import com.nothomealone.calendar.ui.components.ScopeDialog
import com.nothomealone.calendar.ui.components.categoryName
import com.nothomealone.calendar.ui.components.eventWhen
import com.nothomealone.calendar.ui.components.eventWhenLine
import com.nothomealone.calendar.view.asksScope
import com.nothomealone.calendar.view.deleteScopes
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.ModuleLink
import com.nothomealone.links.StoredLink
import com.nothomealone.members.Member
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.repeat.repeatSummaryText
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_event_action_failed
import com.nothomealone.resources.calendar_event_already_shared
import com.nothomealone.resources.calendar_event_birth_year
import com.nothomealone.resources.calendar_event_cancel
import com.nothomealone.resources.calendar_event_close
import com.nothomealone.resources.calendar_event_delete
import com.nothomealone.resources.calendar_event_delete_body
import com.nothomealone.resources.calendar_event_delete_confirm
import com.nothomealone.resources.calendar_event_delete_title
import com.nothomealone.resources.calendar_event_edit
import com.nothomealone.resources.calendar_event_forbidden
import com.nothomealone.resources.calendar_event_load_failed
import com.nothomealone.resources.calendar_event_mobile_no_maps_app
import com.nothomealone.resources.calendar_event_nobody
import com.nothomealone.resources.calendar_event_not_found
import com.nothomealone.resources.calendar_event_participants
import com.nothomealone.resources.calendar_event_private
import com.nothomealone.resources.calendar_event_removed_participant
import com.nothomealone.resources.calendar_event_share
import com.nothomealone.resources.calendar_reminders_mine_save_failed
import com.nothomealone.resources.common_comments_title
import com.nothomealone.resources.ic_cake
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_cloud_off
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_file_text
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_repeat
import com.nothomealone.resources.ic_rotate_cw
import com.nothomealone.resources.ic_share_2
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActionMenuItems
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.shell.itemactions.rememberItemActions
import com.nothomealone.shell.memberColor
import com.nothomealone.states.loadErrorReason
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.AvatarStack
import com.nothomealone.ui.components.AvatarStackMember
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.MenuItem
import com.nothomealone.ui.components.OverflowMenu
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * Design 10.6: one event at [occurrence], in a sheet over the calendar: [EventSheetContent] wired to
 * [viewModel]. It opens as it is composed, and [onDismiss] follows once it closed however it was, a delete
 * included. Edit answers the event through [onEdit], for the host to open the form; Comments asks the host
 * through [onOpenComments] to push the occurrence's thread. Other modules' actions on the event, such as Send to
 * chat, open their sheets over this one and show their snackbars on it, so the member stays on the event; a
 * repeating event's starts with the opened occurrence's When, as on the web.
 */
@Composable
fun EventSheet(
    eventId: String,
    occurrence: String?,
    shownZone: TimeZone,
    navigator: ShellNavigator,
    onDismiss: () -> Unit,
    onEdit: (CalendarEvent) -> Unit,
    onOpenComments: () -> Unit,
    viewModel: EventViewModel = koinViewModel(key = "event-$eventId-${occurrence ?: "-"}") { parametersOf(eventId, occurrence) },
    itemActionRouter: ItemActionRouter = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val state = rememberBottomSheetState()
    val snackbar = rememberSnackbarHostState()
    val itemActions =
        (uiState.event as? LoadState.Content)?.data?.let { rememberEventItemActions(it, shownZone, navigator, snackbar, itemActionRouter) }
    LaunchedEffect(state) { state.show() }
    LaunchedEffect(viewModel) { viewModel.deleted.collect { state.hide() } }
    EventSheetContent(
        state = state,
        uiState = uiState,
        shownZone = shownZone,
        actions =
            EventSheetActions(
                onDismiss = onDismiss,
                onEdit = onEdit,
                onDelete = viewModel::onDelete,
                onShare = viewModel::onShare,
                onOpenPlace = viewModel::onOpenPlace,
                onOpenLink = navigator::openLink,
                onRefresh = viewModel::refresh,
                onSetReminders = viewModel::onSetReminders,
                onResetReminders = viewModel::onResetReminders,
                onOpenComments = onOpenComments,
            ),
        itemActions = itemActions,
        snackbar = snackbar,
    )
}

/**
 * The actions other modules offer on [event], under its title; none on a private event. A repeating event's
 * start with the opened occurrence's When in [shownZone], as on the web.
 */
@Composable
internal fun rememberEventItemActions(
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

/** What the event sheet's controls do. */
class EventSheetActions(
    val onDismiss: () -> Unit = {},
    val onEdit: (CalendarEvent) -> Unit = {},
    /** Deletes the event; the scope is null for one that doesn't repeat. */
    val onDelete: (CalendarEvent, EventScope?) -> Unit = { _, _ -> },
    val onShare: (CalendarEvent) -> Unit = {},
    val onOpenPlace: (String) -> Unit = {},
    /** Opens a linked place in the app, at its path, as any link to another module's item opens. */
    val onOpenLink: (path: String) -> Unit = {},
    val onRefresh: suspend () -> Unit = {},
    /** Sets the member's own reminders, for every repeat; none turns them off. */
    val onSetReminders: (List<ReminderChoice>) -> Unit = {},
    /** Goes back to the member's default reminders. */
    val onResetReminders: () -> Unit = {},
    /** Pushes the occurrence's comments. */
    val onOpenComments: () -> Unit = {},
)

/**
 * The event as drawn from [uiState], in the sheet [state] moves: its title, category and Private, then When on
 * the wall clock of [shownZone], the repeat in words, the place, written, which opens the maps app, or linked, which
 * opens in the app, who takes part, a Birthday's year of birth, the member's own reminders ([MyRemindersRow]), the
 * description and Comments with how many there are. Delete and Edit sit at the foot, each as [CalendarPermissions] allow it; the overflow holds Share,
 * for the member's own private event, then the [itemActions] other modules offer (such as Send to chat).
 * Delete asks first: of a repeating event, which occurrences ([ScopeDialog]). [snackbar]'s snackbars show over the
 * sheet's foot.
 */
@Composable
internal fun EventSheetContent(
    state: BottomSheetState,
    uiState: EventUiState,
    shownZone: TimeZone,
    actions: EventSheetActions,
    itemActions: ItemActions? = null,
    snackbar: SnackbarHostState? = null,
) {
    val event = (uiState.event as? LoadState.Content)?.data
    val permissions = uiState.permissions
    var confirmingDelete by remember { mutableStateOf(false) }
    val footer: (@Composable () -> Unit)? =
        if (event != null && (permissions.mayEdit || permissions.mayDelete(event))) {
            { EventFooter(event = event, permissions = permissions, onEdit = actions.onEdit, onDelete = { confirmingDelete = true }) }
        } else {
            null
        }
    BottomSheet(state = state, onDismiss = actions.onDismiss, title = event?.title, footer = footer, snackbar = snackbar) {
        when (val loaded = uiState.event) {
            LoadState.Loading -> EventSkeleton()
            is LoadState.Error -> EventLoadError(cause = loaded.cause, state = state, onRetry = actions.onRefresh)
            is LoadState.Content -> EventDetails(loaded.data, uiState, shownZone, actions, itemActions)
        }
    }
    itemActions?.OpenSheet()
    if (event != null) {
        DeleteQuestion(
            visible = confirmingDelete,
            event = event,
            busy = uiState.pending == EventAction.Delete,
            onDelete = { scope ->
                confirmingDelete = false
                actions.onDelete(event, scope)
            },
            onDismiss = { confirmingDelete = false },
        )
    }
}

@Composable
private fun EventDetails(
    event: CalendarEvent,
    uiState: EventUiState,
    shownZone: TimeZone,
    actions: EventSheetActions,
    itemActions: ItemActions?,
) {
    EventBadges(event = event, uiState = uiState, itemActions = itemActions, onShare = { actions.onShare(event) })
    uiState.notice?.let { notice ->
        Alert(
            text = stringResource(noticeText(notice)),
            variant = AlertVariant.Danger,
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        )
    }
    val time = eventWhen(event, shownZone)
    ListRow(title = time.day, supportingText = time.times, leading = { RowIcon(Res.drawable.ic_clock) })
    event.repeat?.let { ListRow(title = repeatSummaryText(it), leading = { RowIcon(Res.drawable.ic_repeat) }) }
    val placeLink = event.placeLink
    if (placeLink != null) {
        ModuleLink(
            link = placeLink,
            onOpen = actions.onOpenLink,
            modifier = Modifier.padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2).testTag("event-place-link"),
        )
    } else if (event.place.isNotBlank()) {
        ListRow(
            title = event.place,
            leading = { RowIcon(Res.drawable.ic_map_pin) },
            trailing = { Icon(icon = Res.drawable.ic_external_link, contentDescription = null, size = NhaSpacing.space5) },
            onClick = { actions.onOpenPlace(event.place) },
            modifier = Modifier.testTag("event-place"),
        )
    }
    ParticipantsRow(participants = event.participants, members = uiState.members)
    if (event.category == EventCategory.Birthday && event.birthYear != null) {
        ListRow(
            title = event.birthYear.toString(),
            supportingText = stringResource(Res.string.calendar_event_birth_year),
            leading = { RowIcon(Res.drawable.ic_cake) },
        )
    }
    MyRemindersRow(
        reminders = uiState.reminders,
        repeats = event.repeat != null,
        busy = uiState.pending == EventAction.Reminders,
        onSave = actions.onSetReminders,
        onUseDefault = actions.onResetReminders,
    )
    if (event.description.isNotBlank()) {
        ListRow(title = event.description, leading = { RowIcon(Res.drawable.ic_file_text) })
    }
    ListRow(
        title = stringResource(Res.string.common_comments_title),
        leading = { RowIcon(Res.drawable.ic_message_circle) },
        meta = uiState.commentCount?.toString(),
        trailing = { ListRowChevron() },
        onClick = actions.onOpenComments,
        modifier = Modifier.testTag("event-comments"),
    )
}

/**
 * The category, in the colour of who the event belongs to, Private for its owner, and the overflow while it holds
 * Share or another module's action.
 */
@Composable
private fun EventBadges(
    event: CalendarEvent,
    uiState: EventUiState,
    itemActions: ItemActions?,
    onShare: () -> Unit,
) {
    val firstMember = (event.participants.firstOrNull()?.memberId ?: event.ownerId).let { id -> uiState.members.find { it.id == id } }
    Row(
        modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space5, end = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Badge(text = stringResource(categoryName(event.category)), member = memberColor(firstMember?.colour))
        if (event.private) {
            Badge(text = stringResource(Res.string.calendar_event_private), icon = Res.drawable.ic_lock)
        }
        Spacer(modifier = Modifier.weight(1f))
        val mayShare = uiState.permissions.mayShare(event)
        val offered = itemActions?.takeIf { it.menuItems.isNotEmpty() }
        if (mayShare || offered != null) {
            var expanded by remember { mutableStateOf(false) }
            OverflowMenu(expanded = expanded, onExpandedChange = { expanded = it }, modifier = Modifier.testTag("event-more")) {
                if (mayShare) {
                    MenuItem(
                        text = stringResource(Res.string.calendar_event_share),
                        icon = Res.drawable.ic_share_2,
                        enabled = uiState.pending == null,
                        onClick = {
                            expanded = false
                            onShare()
                        },
                        modifier = Modifier.testTag("event-share"),
                    )
                }
                if (offered != null) ItemActionMenuItems(offered, onPick = { expanded = false })
            }
        } else {
            // The overflow's height, so the badges sit alike with or without it.
            Spacer(modifier = Modifier.height(NhaSpacing.space12))
        }
    }
}

/** Who takes part, by name, with their avatars; one removed from the family since says so. */
@Composable
private fun ParticipantsRow(
    participants: List<EventParticipant>,
    members: List<Member>,
) {
    val names =
        participants.map {
            if (it.removed) stringResource(Res.string.calendar_event_removed_participant, it.displayName) else it.displayName
        }
    val avatars =
        participants.map { participant ->
            val member = members.find { it.id == participant.memberId }
            AvatarStackMember(name = participant.displayName, color = memberColor(member?.colour), photoUrl = member?.avatarUrl)
        }
    ListRow(
        title = names.joinToString(", ").ifEmpty { stringResource(Res.string.calendar_event_nobody) },
        supportingText = stringResource(Res.string.calendar_event_participants),
        leading = { RowIcon(Res.drawable.ic_users) },
        trailing = if (avatars.isEmpty()) null else ({ AvatarStack(members = avatars) }),
    )
}

@Composable
private fun EventFooter(
    event: CalendarEvent,
    permissions: CalendarPermissions,
    onEdit: (CalendarEvent) -> Unit,
    onDelete: () -> Unit,
) {
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        if (permissions.mayDelete(event)) {
            Button(
                text = stringResource(Res.string.calendar_event_delete),
                onClick = onDelete,
                variant = ButtonVariant.DangerGhost,
                leadingIcon = Res.drawable.ic_trash_2,
                modifier = Modifier.testTag("event-delete"),
            )
        }
        Spacer(modifier = Modifier.weight(1f))
        if (permissions.mayEdit) {
            Button(
                text = stringResource(Res.string.calendar_event_edit),
                onClick = { onEdit(event) },
                variant = ButtonVariant.Secondary,
                leadingIcon = Res.drawable.ic_pencil,
                modifier = Modifier.testTag("event-edit"),
            )
        }
    }
}

/** Delete asks first: of a repeating event which occurrences, else a plain question. */
@Composable
private fun DeleteQuestion(
    visible: Boolean,
    event: CalendarEvent,
    busy: Boolean,
    onDelete: (EventScope?) -> Unit,
    onDismiss: () -> Unit,
) {
    if (asksScope(event)) {
        ScopeDialog(
            visible = visible,
            action = ScopeAction.Delete,
            eventTitle = event.title,
            scopes = deleteScopes,
            onConfirm = onDelete,
            onDismiss = onDismiss,
            busy = busy,
        )
        return
    }
    Dialog(
        visible = visible,
        title = stringResource(Res.string.calendar_event_delete_title),
        text = stringResource(Res.string.calendar_event_delete_body, event.title),
        confirm = DialogAction(stringResource(Res.string.calendar_event_delete_confirm)) { onDelete(null) },
        dismiss = DialogAction(stringResource(Res.string.calendar_event_cancel), onDismiss),
        destructive = true,
    )
}

/**
 * The event couldn't load: one gone, or not the member's to see (not found), says so with Close; any other
 * failure says why, with "Try again".
 */
@Composable
private fun EventLoadError(
    cause: Exception,
    state: BottomSheetState,
    onRetry: suspend () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var retrying by remember { mutableStateOf(false) }
    val notFound = (cause as? ApiProblemException)?.problem?.status == HttpStatusCode.NotFound.value
    EmptyState(
        icon = if (notFound) Res.drawable.ic_calendar else Res.drawable.ic_cloud_off,
        title = stringResource(if (notFound) Res.string.calendar_event_not_found else Res.string.calendar_event_load_failed),
        text = if (notFound) "" else stringResource(loadErrorReason(cause)),
        modifier = Modifier.fillMaxWidth().testTag("event-load-error"),
        action = {
            if (notFound) {
                Button(
                    text = stringResource(Res.string.calendar_event_close),
                    onClick = { scope.launch { state.hide() } },
                    variant = ButtonVariant.Secondary,
                )
            } else {
                Button(
                    text = stringResource(Res.string.mobile_states_try_again),
                    onClick = {
                        retrying = true
                        scope.launch {
                            try {
                                onRetry()
                            } finally {
                                retrying = false
                            }
                        }
                    },
                    enabled = !retrying,
                    leadingIcon = Res.drawable.ic_rotate_cw,
                )
            }
        },
    )
}

/** Lines in the shape of the rows, while the event first loads (design 11.1). */
@Composable
private fun EventSkeleton() {
    SkeletonGroup {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space3),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            Skeleton(modifier = Modifier.fillMaxWidth(HEADLINE_WIDTH).height(NhaSpacing.space6))
            repeat(SKELETON_ROWS) {
                Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4), verticalAlignment = Alignment.CenterVertically) {
                    Skeleton(modifier = Modifier.size(NhaSpacing.space6))
                    Box(modifier = Modifier.weight(1f)) { Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space3)) }
                }
            }
        }
    }
}

@Composable
private fun RowIcon(icon: DrawableResource) {
    Icon(icon = icon, contentDescription = null)
}

private fun noticeText(notice: EventNotice): StringResource =
    when (notice) {
        EventNotice.ActionFailed -> Res.string.calendar_event_action_failed
        EventNotice.Forbidden -> Res.string.calendar_event_forbidden
        EventNotice.NotFound -> Res.string.calendar_event_not_found
        EventNotice.AlreadyShared -> Res.string.calendar_event_already_shared
        EventNotice.NoMapsApp -> Res.string.calendar_event_mobile_no_maps_app
        EventNotice.RemindersFailed -> Res.string.calendar_reminders_mine_save_failed
    }

private const val SKELETON_ROWS = 4
private const val HEADLINE_WIDTH = 0.6f
