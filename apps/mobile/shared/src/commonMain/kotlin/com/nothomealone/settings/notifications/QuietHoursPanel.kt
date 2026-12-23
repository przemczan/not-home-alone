package com.nothomealone.settings.notifications

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import com.nothomealone.calendar.view.zoneName
import com.nothomealone.platform.rememberDateTimePicker
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_quiet_every_night
import com.nothomealone.resources.accounts_settings_mobile_quiet_from_to
import com.nothomealone.resources.accounts_settings_mobile_quiet_hours_about
import com.nothomealone.resources.accounts_settings_mobile_quiet_hours_zone
import com.nothomealone.resources.accounts_settings_mobile_quiet_off
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_moon
import com.nothomealone.resources.notifications_settings_quiet_hours_from
import com.nothomealone.resources.notifications_settings_quiet_hours_same_times
import com.nothomealone.resources.notifications_settings_quiet_hours_save
import com.nothomealone.resources.notifications_settings_quiet_hours_title
import com.nothomealone.resources.notifications_settings_quiet_hours_to
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.ValueRow
import com.nothomealone.ui.components.clockText
import kotlinx.datetime.LocalTime
import org.jetbrains.compose.resources.stringResource

/**
 * Quiet hours in the dock: on or off, and From and To, each in the phone's own time picker, in the member's time zone.
 * They save together with the wide button, and the screen closes the panel once they are saved; [sameTimes] says why they
 * weren't. Closing with changes asks first.
 */
@Composable
internal fun quietHoursPanel(
    saved: QuietHours,
    timeZone: String,
    saving: Boolean,
    sameTimes: Boolean,
    onSave: (QuietHours) -> Unit,
    onChanged: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    var chosen by remember(saved) { mutableStateOf(saved) }
    val change = { next: QuietHours ->
        chosen = next
        onChanged()
    }
    val title = stringResource(Res.string.notifications_settings_quiet_hours_title)
    return DockPanel(
        key = "quiet-hours",
        title = title,
        onClose = onClose,
        hasUnsavedChanges = chosen != saved,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.notifications_settings_quiet_hours_save),
                onClick = { onSave(chosen) },
                busy = saving,
            )
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.accounts_settings_mobile_quiet_hours_about))
        OptionSwitchRow(
            text = stringResource(Res.string.accounts_settings_mobile_quiet_every_night),
            icon = Res.drawable.ic_moon,
            checked = chosen.enabled,
            onCheckedChange = { change(chosen.copy(enabled = it)) },
            enabled = !saving,
        )
        TimeRow(stringResource(Res.string.notifications_settings_quiet_hours_from), chosen.from, enabled = !saving) {
            change(chosen.copy(from = it))
        }
        TimeRow(stringResource(Res.string.notifications_settings_quiet_hours_to), chosen.to, enabled = !saving) {
            change(chosen.copy(to = it))
        }
        if (sameTimes) PanelError(stringResource(Res.string.notifications_settings_quiet_hours_same_times))
        PanelHint(stringResource(Res.string.accounts_settings_mobile_quiet_hours_zone, zoneName(timeZone)))
    }
}

@Composable
private fun TimeRow(
    label: String,
    time: LocalTime,
    enabled: Boolean,
    onPick: (LocalTime) -> Unit,
) {
    val picker = rememberDateTimePicker()
    val currentOnPick by rememberUpdatedState(onPick)
    ValueRow(
        label = label,
        icon = Res.drawable.ic_clock,
        values = listOf(clockText(time)),
        onClick = { picker.pickTime(time) { currentOnPick(it) } },
        enabled = enabled,
    )
}

/** When it is quiet, for a status line and the row that leads here: "Quiet from 22:00 to 07:00". */
@Composable
internal fun quietHoursText(quietHours: QuietHours): String =
    if (quietHours.enabled) {
        stringResource(Res.string.accounts_settings_mobile_quiet_from_to, clockText(quietHours.from), clockText(quietHours.to))
    } else {
        stringResource(Res.string.accounts_settings_mobile_quiet_off)
    }
