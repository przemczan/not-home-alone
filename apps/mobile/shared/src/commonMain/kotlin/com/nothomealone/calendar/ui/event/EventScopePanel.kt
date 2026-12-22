package com.nothomealone.calendar.ui.event

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.EventScope
import com.nothomealone.calendar.ui.components.eventStartDay
import com.nothomealone.repeat.repeatSummaryText
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_event_delete_confirm
import com.nothomealone.resources.calendar_scopes_panel_delete_text
import com.nothomealone.resources.calendar_scopes_panel_delete_text_private
import com.nothomealone.resources.calendar_scopes_panel_delete_title
import com.nothomealone.resources.calendar_scopes_panel_following
import com.nothomealone.resources.calendar_scopes_panel_following_from
import com.nothomealone.resources.calendar_scopes_panel_save
import com.nothomealone.resources.calendar_scopes_panel_save_title
import com.nothomealone.resources.calendar_scopes_panel_series
import com.nothomealone.resources.calendar_scopes_panel_series_hint
import com.nothomealone.resources.calendar_scopes_panel_this
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_calendar_arrow_down
import com.nothomealone.resources.ic_repeat
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.text.shortDayAndMonth
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource

/** What the scope is asked of: saving changes, or deleting. */
enum class ScopeAction { Change, Delete }

/** The test tag of the row of [scope] in [scopePanel]. */
internal fun scopeRowTag(scope: EventScope): String = "event-scope-${scope.apiValue}"

/**
 * Which occurrences of the repeating [event] a delete or a change takes (design 10.8): one of [scopes], the first
 * picked to start with, then the wide button, red for a delete, which calls [onConfirm]. [event] is as it was
 * before the change, at the occurrence open.
 */
@Composable
internal fun scopePanel(
    action: ScopeAction,
    event: CalendarEvent,
    shownZone: TimeZone,
    scopes: List<EventScope>,
    onConfirm: (EventScope) -> Unit,
    onClose: () -> Unit,
    busy: Boolean = false,
): DockPanel {
    val deleting = action == ScopeAction.Delete
    val title = stringResource(if (deleting) Res.string.calendar_scopes_panel_delete_title else Res.string.calendar_scopes_panel_save_title)
    var picked by remember(scopes) { mutableStateOf(scopes.first()) }
    return DockPanel(
        key = "event-scope",
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = stringResource(if (deleting) Res.string.calendar_event_delete_confirm else Res.string.calendar_scopes_panel_save),
                icon = if (deleting) Res.drawable.ic_trash_2 else null,
                onClick = { onConfirm(picked) },
                destructive = deleting,
                busy = busy,
            )
        },
    ) {
        PanelTitle(title, supporting = listOfNotNull(event.title, event.repeat?.let { repeatSummaryText(it) }).joinToString(" · "))
        val start = eventStartDay(event, shownZone)
        val day = shortDayAndMonth(start, today = start)
        scopes.forEach { scope ->
            val (text, supporting, icon) =
                when (scope) {
                    EventScope.This -> {
                        Triple(Res.string.calendar_scopes_panel_this, day, Res.drawable.ic_calendar)
                    }

                    EventScope.Following -> {
                        val from = stringResource(Res.string.calendar_scopes_panel_following_from, day)
                        Triple(Res.string.calendar_scopes_panel_following, from, Res.drawable.ic_calendar_arrow_down)
                    }

                    EventScope.Series -> {
                        val hint = stringResource(Res.string.calendar_scopes_panel_series_hint)
                        Triple(Res.string.calendar_scopes_panel_series, hint, Res.drawable.ic_repeat)
                    }
                }
            PickRow(
                text = stringResource(text),
                picked = scope == picked,
                onPick = { picked = scope },
                supporting = supporting,
                icon = icon,
                enabled = !busy,
                modifier = Modifier.testTag(scopeRowTag(scope)),
            )
        }
        if (deleting) {
            PanelHint(
                stringResource(
                    if (event.private) {
                        Res.string.calendar_scopes_panel_delete_text_private
                    } else {
                        Res.string.calendar_scopes_panel_delete_text
                    },
                ),
            )
        }
    }
}
