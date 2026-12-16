package com.nothomealone.settings.notifications

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.notifications_settings_quiet_hours_from
import com.nothomealone.resources.notifications_settings_quiet_hours_label
import com.nothomealone.resources.notifications_settings_quiet_hours_off
import com.nothomealone.resources.notifications_settings_quiet_hours_on
import com.nothomealone.resources.notifications_settings_quiet_hours_same_times
import com.nothomealone.resources.notifications_settings_quiet_hours_save
import com.nothomealone.resources.notifications_settings_quiet_hours_time_zone
import com.nothomealone.resources.notifications_settings_quiet_hours_title
import com.nothomealone.resources.notifications_settings_quiet_hours_to
import com.nothomealone.settings.SheetHint
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.Switch
import com.nothomealone.ui.components.TimeWheel
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.LocalTime
import org.jetbrains.compose.resources.stringResource

/**
 * Design 5.3: quiet hours on or off, and From and To on two 24-hour wheels in 5-minute steps, in the
 * member's [timeZone]. "Save quiet hours" saves; the screen closes the sheet once they are saved, and
 * [sameTimes] keeps it open with the error under the wheels. A swipe down or Back closes it unsaved, and
 * it opens again on the saved hours.
 */
@Composable
internal fun QuietHoursSheet(
    state: BottomSheetState,
    quietHours: QuietHours,
    timeZone: String,
    saving: Boolean,
    sameTimes: Boolean,
    onSave: (QuietHours) -> Unit,
    onChanged: () -> Unit,
) {
    // The footer and the wheels share the choice, so it lives out here; each opening starts from the saved hours.
    var enabled by remember(quietHours) { mutableStateOf(quietHours.enabled) }
    var from by remember(quietHours) { mutableIntStateOf(wheelMinutes(quietHours.from)) }
    var to by remember(quietHours) { mutableIntStateOf(wheelMinutes(quietHours.to)) }
    BottomSheet(
        state = state,
        onDismiss = {
            enabled = quietHours.enabled
            from = wheelMinutes(quietHours.from)
            to = wheelMinutes(quietHours.to)
            onChanged()
        },
        title = stringResource(Res.string.notifications_settings_quiet_hours_title),
        footer = {
            Button(
                text = stringResource(Res.string.notifications_settings_quiet_hours_save),
                onClick = { onSave(QuietHours(enabled = enabled, from = timeOf(from), to = timeOf(to))) },
                enabled = !saving,
                modifier = Modifier.fillMaxWidth(),
            )
        },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            QuietHoursSwitch(
                enabled = enabled,
                from = timeOf(from).toTimeOfDay(),
                to = timeOf(to).toTimeOfDay(),
                onEnabledChange = { enabled = it },
            )
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4)) {
                TimeWheel(
                    hour = from / MINUTES_PER_HOUR,
                    minute = from % MINUTES_PER_HOUR,
                    onTimeChange = { hour, minute ->
                        from = hour * MINUTES_PER_HOUR + minute
                        onChanged()
                    },
                    label = stringResource(Res.string.notifications_settings_quiet_hours_from),
                    minuteStep = MINUTE_STEP,
                    modifier = Modifier.weight(1f),
                )
                TimeWheel(
                    hour = to / MINUTES_PER_HOUR,
                    minute = to % MINUTES_PER_HOUR,
                    onTimeChange = { hour, minute ->
                        to = hour * MINUTES_PER_HOUR + minute
                        onChanged()
                    },
                    label = stringResource(Res.string.notifications_settings_quiet_hours_to),
                    minuteStep = MINUTE_STEP,
                    modifier = Modifier.weight(1f),
                )
            }
            if (sameTimes) {
                Alert(
                    text = stringResource(Res.string.notifications_settings_quiet_hours_same_times),
                    variant = AlertVariant.Danger,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
        // As the web writes a zone: `America/New York`, not `America/New_York`.
        SheetHint(stringResource(Res.string.notifications_settings_quiet_hours_time_zone, timeZone.replace('_', ' ')))
    }
}

/** The switch, with what quiet hours do as chosen on the wheels. */
@Composable
private fun QuietHoursSwitch(
    enabled: Boolean,
    from: String,
    to: String,
    onEnabledChange: (Boolean) -> Unit,
) {
    val label = stringResource(Res.string.notifications_settings_quiet_hours_label)
    val description =
        if (enabled) {
            stringResource(Res.string.notifications_settings_quiet_hours_on, from, to)
        } else {
            stringResource(Res.string.notifications_settings_quiet_hours_off)
        }
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(text = label, style = NhaTheme.typography.body, color = NhaTheme.colors.foreground)
            Text(text = description, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
        }
        Switch(checked = enabled, onCheckedChange = onEnabledChange, label = label, showLabel = false)
    }
}

/**
 * [time] as minutes after midnight on the wheels' 5-minute steps: a time set elsewhere off the steps, such
 * as 22:58 on the web, goes to the nearest step, 23:00, and 23:58 to 00:00.
 */
internal fun wheelMinutes(time: LocalTime): Int {
    val minutes = time.hour * MINUTES_PER_HOUR + time.minute
    return (minutes + MINUTE_STEP / 2) / MINUTE_STEP * MINUTE_STEP % MINUTES_PER_DAY
}

private fun timeOf(minutes: Int): LocalTime = LocalTime(minutes / MINUTES_PER_HOUR, minutes % MINUTES_PER_HOUR)

private const val MINUTE_STEP = 5
private const val MINUTES_PER_HOUR = 60
private const val MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR
