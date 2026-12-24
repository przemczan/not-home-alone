package com.nothomealone.calendar.ui.event

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.calendar.data.MyEventReminders
import com.nothomealone.calendar.data.OWN_REMINDERS_MAX
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.data.ReminderKind
import com.nothomealone.calendar.ui.components.reminderChoiceLabel
import com.nothomealone.calendar.ui.components.reminderChoicesText
import com.nothomealone.calendar.view.offers
import com.nothomealone.calendar.view.reminderChoicesFor
import com.nothomealone.calendar.view.sameChoiceAs
import com.nothomealone.calendar.view.withReminder
import com.nothomealone.platform.rememberDateTimePicker
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_reminders_mine_every_repeat
import com.nothomealone.resources.calendar_reminders_mine_panel_another
import com.nothomealone.resources.calendar_reminders_mine_panel_none_hint
import com.nothomealone.resources.calendar_reminders_mine_panel_picked
import com.nothomealone.resources.calendar_reminders_mine_panel_save
import com.nothomealone.resources.calendar_reminders_mine_panel_times
import com.nothomealone.resources.calendar_reminders_mine_title
import com.nothomealone.resources.calendar_reminders_mine_use_default
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_rotate_ccw
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.components.clockText
import org.jetbrains.compose.resources.stringResource

/** What most people pick for a timed event, in minutes before it; "Another time" shows the rest. */
private val UsualMinutes = setOf(0, 10, 60, 1440)

/**
 * The member's own reminders on the event, for every repeat of it: up to [OWN_REMINDERS_MAX] of the times its kind
 * offers, none to turn them off, each all-day one with its time of day. Once they set their own, [default], null
 * until it loads, is what "Use my default" goes back to.
 */
@Composable
internal fun eventRemindersPanel(
    reminders: MyEventReminders,
    default: List<ReminderChoice>?,
    repeats: Boolean,
    onSave: (List<ReminderChoice>) -> Unit,
    onUseDefault: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val now = remember(reminders) { (reminders.own ?: reminders.effective).filter(reminders.kind::offers).take(OWN_REMINDERS_MAX) }
    return reminderPicksPanel(
        kind = reminders.kind,
        now = now,
        save = stringResource(Res.string.calendar_reminders_mine_panel_save),
        asksBeforeClosing = true,
        onSave = onSave,
        onClose = onClose,
    ) {
        if (reminders.own != null) {
            OptionRow(
                text = stringResource(Res.string.calendar_reminders_mine_use_default),
                icon = Res.drawable.ic_rotate_ccw,
                value = default?.let { reminderChoicesText(it) },
                onClick = onUseDefault,
            )
        }
        if (repeats) PanelHint(stringResource(Res.string.calendar_reminders_mine_every_repeat))
    }
}

/**
 * Up to [OWN_REMINDERS_MAX] of the reminders [kind] offers, starting from [now], and what [after] says under them. The
 * wide button, [save], answers through [onSave]. Over a form it returns there without asking; by itself it
 * [asksBeforeClosing] with changes.
 */
@Composable
internal fun reminderPicksPanel(
    kind: ReminderKind,
    now: List<ReminderChoice>,
    save: String,
    asksBeforeClosing: Boolean,
    onSave: (List<ReminderChoice>) -> Unit,
    onClose: () -> Unit,
    after: @Composable () -> Unit = {},
): DockPanel {
    var chosen by remember(now) { mutableStateOf(now) }
    val title = stringResource(Res.string.calendar_reminders_mine_title)
    return DockPanel(
        key = "event-reminders",
        title = title,
        onClose = onClose,
        hasUnsavedChanges = asksBeforeClosing && chosen.toSet() != now.toSet(),
        row = { DockButtonRow(text = save, onClick = { onSave(chosen) }, modifier = Modifier.testTag("my-reminders-save")) },
    ) {
        PanelTitle(
            title = title,
            supporting =
                stringResource(
                    Res.string.calendar_reminders_mine_panel_picked,
                    chosen.size.toString(),
                    OWN_REMINDERS_MAX.toString(),
                ),
        )
        ReminderPicks(kind, now, chosen, onChosenChange = { chosen = it })
        DayTimes(chosen, onChosenChange = { chosen = it })
        if (chosen.isEmpty()) PanelHint(stringResource(Res.string.calendar_reminders_mine_panel_none_hint))
        after()
    }
}

/** The usual times and those the member has [now], and the rest once asked for. */
@Composable
private fun ReminderPicks(
    kind: ReminderKind,
    now: List<ReminderChoice>,
    chosen: List<ReminderChoice>,
    onChosenChange: (List<ReminderChoice>) -> Unit,
) {
    val offered = reminderChoicesFor(kind)
    val usual = offered.filter { it !is ReminderChoice.Timed || it.minutesBefore in UsualMinutes || it in now }
    var all by remember { mutableStateOf(false) }
    (if (all) offered else usual).forEach { choice ->
        val picked = chosen.any { it.sameChoiceAs(choice) }
        PickRow(
            text = reminderChoiceLabel(choice),
            picked = picked,
            onPick = { onChosenChange(chosen.withReminder(choice, !picked)) },
            icon = if (choice.isAtStart) Res.drawable.ic_clock else Res.drawable.ic_bell,
            enabled = picked || chosen.size < OWN_REMINDERS_MAX,
        )
    }
    if (!all && usual.size < offered.size) {
        OptionRow(
            text = stringResource(Res.string.calendar_reminders_mine_panel_another),
            icon = Res.drawable.ic_plus,
            onClick = { all = true },
        )
    }
}

private val ReminderChoice.isAtStart: Boolean
    get() =
        when (this) {
            is ReminderChoice.Timed -> minutesBefore == 0
            is ReminderChoice.Day -> daysBefore == 0
        }

/** The time of day of each chosen all-day reminder; a tap picks another. */
@Composable
private fun DayTimes(
    chosen: List<ReminderChoice>,
    onChosenChange: (List<ReminderChoice>) -> Unit,
) {
    val days = chosen.filterIsInstance<ReminderChoice.Day>()
    if (days.isEmpty()) return
    val picker = rememberDateTimePicker()
    PanelLabel(stringResource(Res.string.calendar_reminders_mine_panel_times))
    days.sortedBy { it.daysBefore }.forEach { day ->
        OptionRow(
            text = reminderChoiceLabel(day),
            icon = Res.drawable.ic_clock,
            value = clockText(day.time),
            onClick = {
                picker.pickTime(day.time) { time -> onChosenChange(chosen.map { if (it == day) day.copy(time = time) else it }) }
            },
        )
    }
}
