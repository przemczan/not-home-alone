package com.nothomealone.calendar.ui.event

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.EventParticipant
import com.nothomealone.calendar.data.MyEventReminders
import com.nothomealone.calendar.data.ReminderSource
import com.nothomealone.calendar.ui.components.categoryName
import com.nothomealone.calendar.ui.components.eventWhenStatus
import com.nothomealone.calendar.ui.components.reminderChoiceText
import com.nothomealone.calendar.ui.components.reminderSettingText
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.ModuleLinkRow
import com.nothomealone.madethrough.MadeThroughRows
import com.nothomealone.members.Member
import com.nothomealone.notifications.recentTime
import com.nothomealone.repeat.repeatSummaryText
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_categories_event
import com.nothomealone.resources.calendar_event_birth_year
import com.nothomealone.resources.calendar_event_category
import com.nothomealone.resources.calendar_event_close
import com.nothomealone.resources.calendar_event_delete_confirm
import com.nothomealone.resources.calendar_event_not_found
import com.nothomealone.resources.calendar_event_panel_birthday_reminder
import com.nothomealone.resources.calendar_event_panel_default_reminder
import com.nothomealone.resources.calendar_event_panel_gone
import com.nothomealone.resources.calendar_event_panel_no_reminder
import com.nothomealone.resources.calendar_event_panel_not_loaded
import com.nothomealone.resources.calendar_event_panel_open_in_maps
import com.nothomealone.resources.calendar_event_panel_reminders
import com.nothomealone.resources.calendar_event_participants
import com.nothomealone.resources.calendar_event_private
import com.nothomealone.resources.calendar_event_private_hint
import com.nothomealone.resources.calendar_event_removed_participant
import com.nothomealone.resources.calendar_event_share
import com.nothomealone.resources.calendar_form_edit_title
import com.nothomealone.resources.calendar_reminders_mine_load_failed
import com.nothomealone.resources.calendar_reminders_mine_title
import com.nothomealone.resources.common_comments_title
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_cake
import com.nothomealone.resources.ic_file_text
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_message_square
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_repeat
import com.nothomealone.resources.ic_share_2
import com.nothomealone.resources.ic_tag
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.ic_users
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.states.loadErrorReason
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.AvatarStack
import com.nothomealone.ui.components.AvatarStackMember
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor
import io.ktor.http.HttpStatusCode
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** What the event's panel leads to. */
internal class EventPanelActions(
    val onClose: () -> Unit = {},
    val onEdit: (CalendarEvent) -> Unit = {},
    /** Opens a written place in the maps app. */
    val onOpenPlace: (String) -> Unit = {},
    /** Opens a linked place in the app, at its path. */
    val onOpenLink: (path: String) -> Unit = {},
    val onRefresh: suspend () -> Unit = {},
    val onOpen: (EventSubPanel) -> Unit = {},
)

/**
 * The event itself: its title over when it is, with the faces of who takes part, then what else is known of it. With
 * edit the wide button edits it and Comments, with how many there are, are at the right; without, they are the wide
 * button. The dots are there while it has options ([hasOptions]).
 */
@Composable
internal fun eventDetailsPanel(
    eventId: String,
    uiState: EventUiState,
    shownZone: TimeZone,
    thisYear: Int,
    now: Instant,
    hasOptions: Boolean,
    actions: EventPanelActions,
): DockPanel {
    val key = "event-$eventId"
    return when (val loaded = uiState.event) {
        LoadState.Loading -> {
            DockPanel(
                key = key,
                title = stringResource(Res.string.calendar_categories_event),
                onClose = actions.onClose,
                row = { EventRow(event = null, uiState = uiState, actions = actions) },
            ) { PartLoading() }
        }

        is LoadState.Error -> {
            eventErrorPanel(key, loaded.cause, actions)
        }

        is LoadState.Content -> {
            val event = loaded.data
            DockPanel(
                key = key,
                title = event.title,
                onClose = actions.onClose,
                row = {
                    EventRow(
                        event = event,
                        uiState = uiState,
                        actions = actions,
                        onOptions = if (hasOptions) ({ actions.onOpen(EventSubPanel.Options) }) else null,
                    )
                },
            ) { EventDetails(event, uiState, shownZone, thisYear, now, actions) }
        }
    }
}

/** The dock's row under the event and its options, which leave [onOptions] out so the cross goes back; greyed until it loads. */
@Composable
private fun EventRow(
    event: CalendarEvent?,
    uiState: EventUiState,
    actions: EventPanelActions,
    onOptions: (() -> Unit)? = null,
) {
    val comments = stringResource(Res.string.common_comments_title)
    val count = uiState.commentCount ?: 0
    val openComments = { actions.onOpen(EventSubPanel.Comments) }
    if (uiState.permissions.mayEdit) {
        DockButtonRow(
            text = stringResource(Res.string.calendar_form_edit_title),
            icon = Res.drawable.ic_pencil,
            onClick = { event?.let(actions.onEdit) },
            onOptions = onOptions,
            enabled = event != null,
            secondary = event?.let { DockAction(comments, Res.drawable.ic_message_square, count, onClick = openComments) },
            main = false,
        )
    } else {
        DockButtonRow(
            text = if (count > 0) "$comments · $count" else comments,
            icon = Res.drawable.ic_message_square,
            onClick = openComments,
            onOptions = onOptions,
            enabled = event != null,
            main = false,
        )
    }
}

/** One gone, or not the member's to see, says so; any other failure says why, with "Try again". */
@Composable
private fun eventErrorPanel(
    key: Any,
    cause: Exception,
    actions: EventPanelActions,
): DockPanel {
    val notFound = (cause as? ApiProblemException)?.problem?.status == HttpStatusCode.NotFound.value
    return if (notFound) {
        eventGonePanel(key, stringResource(Res.string.calendar_event_not_found), actions.onClose)
    } else {
        eventNotLoadedPanel(key, cause, actions.onRefresh, actions.onClose)
    }
}

/** An event that isn't there any more, as [text] says, with Close on the wide button. */
@Composable
internal fun eventGonePanel(
    key: Any,
    text: String,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.calendar_event_panel_gone)
    return DockPanel(
        key = key,
        title = title,
        onClose = onClose,
        row = { DockButtonRow(text = stringResource(Res.string.calendar_event_close), onClick = onClose) },
    ) {
        PanelTitle(title)
        PanelText(text)
    }
}

/** An event that didn't load because of [cause], with "Try again". */
@Composable
internal fun eventNotLoadedPanel(
    key: Any,
    cause: Exception,
    onRefresh: suspend () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.calendar_event_panel_not_loaded)
    val text = stringResource(loadErrorReason(cause))
    return DockPanel(key = key, title = title, onClose = onClose, row = { TryAgainRow(onRefresh) }) {
        PanelTitle(title)
        PanelText(text)
    }
}

@Composable
private fun EventDetails(
    event: CalendarEvent,
    uiState: EventUiState,
    shownZone: TimeZone,
    thisYear: Int,
    now: Instant,
    actions: EventPanelActions,
) {
    PanelTitle(
        title = event.title,
        supporting = eventWhenStatus(event, shownZone, thisYear),
        trailing = if (event.participants.isEmpty()) null else ({ Faces(event.participants, uiState.members) }),
    )
    val placeLink = event.placeLink
    if (placeLink != null) {
        ModuleLinkRow(link = placeLink, onOpen = actions.onOpenLink, modifier = Modifier.testTag("event-place-link"))
    } else if (event.place.isNotBlank()) {
        DetailRow(
            text = event.place,
            icon = Res.drawable.ic_map_pin,
            supporting = stringResource(Res.string.calendar_event_panel_open_in_maps),
            onClick = { actions.onOpenPlace(event.place) },
            modifier = Modifier.testTag("event-place"),
        )
    }
    event.repeat?.let { DetailRow(text = repeatSummaryText(it), icon = Res.drawable.ic_repeat) }
    ReminderRow(uiState.reminders, onOpen = { actions.onOpen(EventSubPanel.Reminders) }.takeIf { uiState.pending == null })
    if (event.description.isNotBlank()) DetailRow(text = event.description, icon = Res.drawable.ic_file_text)
    // The faces say who takes part, but not everyone's when there are many, nor who left the family.
    if (event.participants.size > FACES_SHOWN || event.participants.any { it.removed }) {
        DetailRow(
            text = participantNames(event.participants),
            icon = Res.drawable.ic_users,
            supporting = stringResource(Res.string.calendar_event_participants),
        )
    }
    when (event.category) {
        EventCategory.Event, EventCategory.Other -> {}

        EventCategory.Birthday -> {
            event.birthYear?.let {
                DetailRow(it.toString(), Res.drawable.ic_cake, supporting = stringResource(Res.string.calendar_event_birth_year))
            }
        }

        else -> {
            DetailRow(
                text = stringResource(categoryName(event.category)),
                icon = Res.drawable.ic_tag,
                supporting = stringResource(Res.string.calendar_event_category),
            )
        }
    }
    if (event.private) {
        DetailRow(
            text = stringResource(Res.string.calendar_event_private),
            icon = Res.drawable.ic_lock,
            supporting = stringResource(Res.string.calendar_event_private_hint),
        )
    }
    MadeThroughRows(
        item = event.madeThrough,
        members = uiState.members,
        addedAt = event.createdAt?.let { recentTime(it, now, shownZone) },
        // No time for a repeating event's change: it may be another day's, and `updatedAt` this one's.
        changedAt = event.updatedAt?.takeIf { event.repeat == null }?.let { recentTime(it, now, shownZone) },
    )
}

@Composable
private fun Faces(
    participants: List<EventParticipant>,
    members: List<Member>,
) {
    AvatarStack(
        members =
            participants.map { participant ->
                val member = members.find { it.id == participant.memberId }
                AvatarStackMember(name = participant.displayName, color = memberColor(member?.colour), photoUrl = member?.avatarUrl)
            },
        max = FACES_SHOWN,
        size = AvatarSize.Sm,
        ring = NhaTheme.colors.popover,
    )
}

/** Who takes part, by name; one removed from the family since says so. */
@Composable
private fun participantNames(participants: List<EventParticipant>): String =
    participants
        .map {
            if (it.removed) stringResource(Res.string.calendar_event_removed_participant, it.displayName) else it.displayName
        }.joinToString(", ")

/** What reminds the member of the event, and whether that is their own choice; nothing until it loads. */
@Composable
private fun ReminderRow(
    reminders: LoadState<MyEventReminders>,
    onOpen: (() -> Unit)?,
) {
    when (reminders) {
        LoadState.Loading -> {}

        is LoadState.Error -> {
            DetailRow(
                text = stringResource(Res.string.calendar_reminders_mine_title),
                icon = Res.drawable.ic_bell,
                supporting = stringResource(Res.string.calendar_reminders_mine_load_failed),
            )
        }

        is LoadState.Content -> {
            val shown = reminders.data
            val times =
                shown.effective.mapIndexed { index, choice -> if (index == 0) reminderSettingText(choice) else reminderChoiceText(choice) }
            DetailRow(
                text = times.joinToString(", ").ifEmpty { stringResource(Res.string.calendar_event_panel_no_reminder) },
                icon = Res.drawable.ic_bell,
                supporting =
                    when (shown.source) {
                        ReminderSource.Own, ReminderSource.None -> {
                            val count = shown.effective.size.coerceAtLeast(1)
                            pluralStringResource(Res.plurals.calendar_event_panel_reminders, count)
                        }

                        ReminderSource.Default -> {
                            stringResource(Res.string.calendar_event_panel_default_reminder)
                        }

                        ReminderSource.Birthday -> {
                            stringResource(Res.string.calendar_event_panel_birthday_reminder)
                        }
                    },
                onClick = onOpen,
                modifier = Modifier.testTag("event-reminders"),
            )
        }
    }
}

/** Whether [eventOptionsPanel] would hold anything. */
internal fun hasOptions(
    event: CalendarEvent,
    permissions: CalendarPermissions,
    itemActions: ItemActions?,
): Boolean = permissions.mayShare(event) || permissions.mayDelete(event) || itemActions?.menuItems.orEmpty().isNotEmpty()

/** What else can be done with the event, each only where the member may; [itemActions] are those other modules offer on it. */
@Composable
internal fun eventOptionsPanel(
    event: CalendarEvent,
    uiState: EventUiState,
    itemActions: ItemActions?,
    onShare: () -> Unit,
    onEdit: () -> Unit,
    onOpen: (EventSubPanel?) -> Unit,
    onClose: () -> Unit,
): DockPanel =
    DockPanel(
        key = "event-options",
        title = event.title,
        onClose = onClose,
        row = { EventRow(event, uiState, EventPanelActions(onEdit = { onEdit() }, onOpen = onOpen)) },
    ) {
        PanelTitle(event.title)
        if (uiState.permissions.mayShare(event)) {
            OptionRow(
                text = stringResource(Res.string.calendar_event_share),
                icon = Res.drawable.ic_share_2,
                onClick = onShare,
                enabled = uiState.pending == null,
                modifier = Modifier.testTag("event-share"),
            )
        }
        itemActions?.menuItems.orEmpty().forEach { item ->
            OptionRow(
                text = stringResource(item.label),
                icon = item.icon,
                onClick = closeThen(item.onSelect),
                supporting = item.supportingText?.let { stringResource(it) },
                enabled = item.enabled,
            )
        }
        if (uiState.permissions.mayDelete(event)) {
            OptionRow(
                text = stringResource(Res.string.calendar_event_delete_confirm),
                icon = Res.drawable.ic_trash_2,
                onClick = closeThen { onOpen(EventSubPanel.Delete) },
                destructive = true,
                modifier = Modifier.testTag("event-delete"),
            )
        }
    }

/** How many of who takes part show by face; the rest are a number. */
private const val FACES_SHOWN = 3
