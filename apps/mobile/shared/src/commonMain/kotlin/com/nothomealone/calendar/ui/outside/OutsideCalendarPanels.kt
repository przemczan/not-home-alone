package com.nothomealone.calendar.ui.outside

import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.OutsideCalendar
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_outside_getting_events
import com.nothomealone.resources.calendar_outside_getting_events_hint
import com.nothomealone.resources.calendar_outside_hidden
import com.nothomealone.resources.calendar_outside_last_updated
import com.nothomealone.resources.calendar_outside_not_updated_yet
import com.nothomealone.resources.calendar_outside_offline_change
import com.nothomealone.resources.calendar_outside_panel_edit
import com.nothomealone.resources.calendar_outside_panel_old_events_show
import com.nothomealone.resources.calendar_outside_panel_refresh
import com.nothomealone.resources.calendar_outside_panel_remove
import com.nothomealone.resources.calendar_outside_panel_replace_link
import com.nothomealone.resources.calendar_outside_panel_share
import com.nothomealone.resources.calendar_outside_panel_show
import com.nothomealone.resources.calendar_outside_panel_show_hint
import com.nothomealone.resources.calendar_outside_panel_skipped
import com.nothomealone.resources.calendar_outside_panel_skipped_hint
import com.nothomealone.resources.calendar_outside_panel_updates_itself
import com.nothomealone.resources.calendar_outside_remove_private
import com.nothomealone.resources.calendar_outside_remove_shared
import com.nothomealone.resources.calendar_outside_remove_title
import com.nothomealone.resources.calendar_outside_share_confirm
import com.nothomealone.resources.calendar_outside_share_text
import com.nothomealone.resources.calendar_outside_share_title
import com.nothomealone.resources.calendar_outside_shown
import com.nothomealone.resources.calendar_outside_updated
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_eye
import com.nothomealone.resources.ic_eye_off
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.ic_triangle_alert
import com.nothomealone.resources.ic_users
import com.nothomealone.ui.components.CalloutRow
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.OutsideMark
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.questionPanel
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** What the panels over the list do. */
internal class OutsideCalendarsPanelActions(
    val onOpen: (OutsideCalendarsPanel) -> Unit = {},
    val onOpenForm: (OutsideCalendarFormKind) -> Unit = {},
    /** Closes the topmost panel, back to the one under it. */
    val onClose: () -> Unit = {},
    val onShownChange: (OutsideCalendar, shown: Boolean) -> Unit = { _, _ -> },
    val onRefreshCalendar: (OutsideCalendar) -> Unit = {},
    val onRemove: (OutsideCalendar) -> Unit = {},
    val onShare: (OutsideCalendar) -> Unit = {},
    /** The open form's wide button. */
    val onSend: () -> Unit = {},
)

/** The panel open over the list, or null for none, or while its calendar isn't loaded. */
@Composable
internal fun outsideCalendarsPanel(
    uiState: OutsideCalendarsUiState,
    actions: OutsideCalendarsPanelActions,
    now: Instant,
    timeZone: TimeZone,
): DockPanel? {
    val open = uiState.open ?: return null
    if (open is OutsideCalendarsPanel.Form) return outsideCalendarFormPanel(open.form, uiState.sending, actions)
    val calendar = (uiState.calendars as? LoadState.Content)?.data?.firstOrNull { it.id == open.calendarId } ?: return null
    return when (open) {
        is OutsideCalendarsPanel.Options -> optionsPanel(calendar, uiState.permissions, actions)
        is OutsideCalendarsPanel.Remove -> removePanel(calendar, uiState.sending, actions)
        is OutsideCalendarsPanel.Share -> sharePanel(calendar, uiState.sending, actions)
        else -> calendarPanel(calendar, uiState, actions, now, timeZone)
    }
}

/** One calendar: what is wrong with it, whether the member's own calendar shows it, and when it was last updated. */
@Composable
private fun calendarPanel(
    calendar: OutsideCalendar,
    uiState: OutsideCalendarsUiState,
    actions: OutsideCalendarsPanelActions,
    now: Instant,
    timeZone: TimeZone,
): DockPanel {
    val permissions = uiState.permissions
    return DockPanel(
        key = "outside-calendar-${calendar.id}",
        title = calendar.name,
        onClose = actions.onClose,
        row =
            when {
                !permissions.mayChange(calendar) -> null
                uiState.offline -> ({ OfflineRow() })
                else -> ({ CalendarRow(calendar, hasOptions(calendar, permissions), actions) })
            },
    ) {
        PanelTitle(
            title = calendar.name,
            supporting = ownerLine(calendar, permissions.memberId),
            trailing = { OutsideMark(memberColor(calendar.colour)) },
        )
        calendar.error?.let { error ->
            val replaceLink = { actions.onOpenForm(OutsideCalendarFormKind.ReplaceLink(calendar)) }
            CalloutRow(
                title = stringResource(errorTitle(error)),
                text = errorHelp(calendar, error, permissions),
                onClick = replaceLink.takeIf { error.asksForLink && permissions.mayReplaceLink(calendar) && !uiState.offline },
                modifier = Modifier.testTag("outside-calendar-error"),
            ) { Icon(Res.drawable.ic_circle_alert, contentDescription = null, tint = NhaTheme.colors.destructiveText) }
        }
        ShownRow(calendar, uiState.offline, onChange = { actions.onShownChange(calendar, it) })
        UpdatedRow(calendar, now, timeZone)
        if (calendar.skippedEvents > 0) {
            DetailRow(
                text =
                    pluralStringResource(Res.plurals.calendar_outside_panel_skipped, calendar.skippedEvents, calendar.skippedEvents),
                icon = Res.drawable.ic_triangle_alert,
                supporting = stringResource(Res.string.calendar_outside_panel_skipped_hint),
            )
        }
    }
}

/** The dock's row under a calendar the member may change; the dots go with the last of its options. */
@Composable
private fun CalendarRow(
    calendar: OutsideCalendar,
    hasOptions: Boolean,
    actions: OutsideCalendarsPanelActions,
) = DockButtonRow(
    text = stringResource(Res.string.calendar_outside_panel_edit),
    icon = Res.drawable.ic_pencil,
    onClick = { actions.onOpenForm(OutsideCalendarFormKind.Edit(calendar)) },
    onOptions = if (hasOptions) ({ actions.onOpen(OutsideCalendarsPanel.Options(calendar.id)) }) else null,
    secondary =
        DockAction(stringResource(Res.string.calendar_outside_panel_refresh), Res.drawable.ic_refresh_cw, busy = calendar.refreshing) {
            actions.onRefreshCalendar(calendar)
        },
    main = false,
)

/** Reading works offline, changing waits. */
@Composable
private fun OfflineRow() =
    DockFieldRow(
        state = rememberTextFieldState(),
        placeholder = stringResource(Res.string.calendar_outside_offline_change),
        enabled = false,
    )

@Composable
private fun ShownRow(
    calendar: OutsideCalendar,
    offline: Boolean,
    onChange: (Boolean) -> Unit,
) {
    val icon = if (calendar.hidden) Res.drawable.ic_eye_off else Res.drawable.ic_eye
    if (offline) {
        DetailRow(stringResource(if (calendar.hidden) Res.string.calendar_outside_hidden else Res.string.calendar_outside_shown), icon)
    } else {
        OptionSwitchRow(
            text = stringResource(Res.string.calendar_outside_panel_show),
            icon = icon,
            checked = !calendar.hidden,
            onCheckedChange = onChange,
            supporting = stringResource(Res.string.calendar_outside_panel_show_hint),
            modifier = Modifier.testTag("outside-calendar-shown"),
        )
    }
}

@Composable
private fun UpdatedRow(
    calendar: OutsideCalendar,
    now: Instant,
    timeZone: TimeZone,
) {
    val updated = calendar.lastUpdatedAt?.let { updatedWhen(it, now, timeZone) }
    val failed = calendar.error != null
    DetailRow(
        text =
            when {
                calendar.refreshing -> stringResource(Res.string.calendar_outside_getting_events)
                updated == null -> stringResource(Res.string.calendar_outside_not_updated_yet)
                failed -> stringResource(Res.string.calendar_outside_last_updated, updated)
                else -> stringResource(Res.string.calendar_outside_updated, updated)
            },
        icon = Res.drawable.ic_clock,
        busy = calendar.refreshing,
        supporting =
            stringResource(
                when {
                    calendar.refreshing -> Res.string.calendar_outside_getting_events_hint
                    failed && updated != null -> Res.string.calendar_outside_panel_old_events_show
                    else -> Res.string.calendar_outside_panel_updates_itself
                },
            ),
    )
}

private fun hasOptions(
    calendar: OutsideCalendar,
    permissions: CalendarPermissions,
): Boolean = permissions.mayShare(calendar) || permissions.mayReplaceLink(calendar) || permissions.mayRemove(calendar)

@Composable
private fun optionsPanel(
    calendar: OutsideCalendar,
    permissions: CalendarPermissions,
    actions: OutsideCalendarsPanelActions,
): DockPanel =
    DockPanel(
        key = "outside-calendar-options",
        title = calendar.name,
        onClose = actions.onClose,
        // The calendar's own row, its dots now the cross that goes back to it.
        row = { CalendarRow(calendar, hasOptions = false, actions) },
    ) {
        PanelTitle(calendar.name)
        if (permissions.mayShare(calendar)) {
            OptionRow(
                text = stringResource(Res.string.calendar_outside_panel_share),
                icon = Res.drawable.ic_users,
                onClick = { actions.onOpen(OutsideCalendarsPanel.Share(calendar.id)) },
            )
        }
        if (permissions.mayReplaceLink(calendar)) {
            OptionRow(
                text = stringResource(Res.string.calendar_outside_panel_replace_link),
                icon = Res.drawable.ic_link,
                onClick = { actions.onOpenForm(OutsideCalendarFormKind.ReplaceLink(calendar)) },
            )
        }
        if (permissions.mayRemove(calendar)) {
            OptionRow(
                text = stringResource(Res.string.calendar_outside_panel_remove),
                icon = Res.drawable.ic_trash_2,
                onClick = { actions.onOpen(OutsideCalendarsPanel.Remove(calendar.id)) },
                destructive = true,
            )
        }
    }

@Composable
private fun removePanel(
    calendar: OutsideCalendar,
    busy: Boolean,
    actions: OutsideCalendarsPanelActions,
): DockPanel =
    questionPanel(
        key = "outside-calendar-remove",
        title = stringResource(Res.string.calendar_outside_remove_title, calendar.name),
        text =
            stringResource(if (calendar.private) Res.string.calendar_outside_remove_private else Res.string.calendar_outside_remove_shared),
        act = stringResource(Res.string.calendar_outside_panel_remove),
        onAct = { actions.onRemove(calendar) },
        onClose = actions.onClose,
        busy = busy,
    )

@Composable
private fun sharePanel(
    calendar: OutsideCalendar,
    busy: Boolean,
    actions: OutsideCalendarsPanelActions,
): DockPanel =
    questionPanel(
        key = "outside-calendar-share",
        title = stringResource(Res.string.calendar_outside_share_title, calendar.name),
        text = stringResource(Res.string.calendar_outside_share_text),
        act = stringResource(Res.string.calendar_outside_share_confirm),
        onAct = { actions.onShare(calendar) },
        onClose = actions.onClose,
        busy = busy,
        destructive = false,
    )
