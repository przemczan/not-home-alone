package com.nothomealone.location.sharing

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_bell_plus
import com.nothomealone.resources.ic_eye
import com.nothomealone.resources.ic_eye_off
import com.nothomealone.resources.ic_plug
import com.nothomealone.resources.location_location_switch_stops_integrations
import com.nothomealone.resources.location_location_switch_stops_integrations_body
import com.nothomealone.resources.location_location_switch_stops_only_hide
import com.nothomealone.resources.location_location_switch_stops_only_hide_body
import com.nothomealone.resources.location_location_switch_stops_people_body
import com.nothomealone.resources.location_location_switch_stops_people_off
import com.nothomealone.resources.location_location_switch_stops_people_paused
import com.nothomealone.resources.location_location_switch_stops_reminders
import com.nothomealone.resources.location_location_switch_stops_reminders_off
import com.nothomealone.resources.location_location_switch_stops_reminders_paused
import com.nothomealone.resources.location_location_switch_stops_until_then
import com.nothomealone.resources.location_location_switch_stops_what_stops
import com.nothomealone.resources.location_location_switch_turn_off_body
import com.nothomealone.resources.location_location_switch_turn_off_confirm
import com.nothomealone.resources.location_location_switch_turn_off_title
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** Turn off location: what stops with it, for a member whose location is used for more than who sees them. */
@Composable
internal fun turnOffPanel(
    sharing: YourSharing,
    switch: OwnSwitch,
    busy: Boolean,
    onTurnOff: () -> Unit,
    onWhoSeesYou: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.location_location_switch_turn_off_title)
    return DockPanel(
        key = "turn-off-location",
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.location_location_switch_turn_off_confirm),
                icon = Res.drawable.ic_eye_off,
                busy = busy,
                onClick = onTurnOff,
            )
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.location_location_switch_turn_off_body))
        WhatStops(sharing, switch, pausedUntil = null, onWhoSeesYou)
    }
}

/**
 * What a pause until [pausedUntil], or turning off when null, stops: only what applies
 * (docs/location/decisions/0012-one-location-switch.md#pausing-and-turning-off). Then the way to hide from the family
 * alone, where that leaves the rest working.
 */
@Composable
internal fun WhatStops(
    sharing: YourSharing,
    switch: OwnSwitch,
    pausedUntil: String?,
    onWhoSeesYou: () -> Unit,
) {
    val seeing = sharing.seeing
    val reminders = switch.uses.reminders
    if (seeing.isEmpty() && !switch.uses.any) return
    PanelLabel(
        stringResource(
            if (pausedUntil == null) {
                Res.string.location_location_switch_stops_what_stops
            } else {
                Res.string.location_location_switch_stops_until_then
            },
        ),
    )
    if (seeing.isNotEmpty()) {
        StopRow(
            icon = Res.drawable.ic_eye_off,
            title =
                if (pausedUntil == null) {
                    pluralStringResource(Res.plurals.location_location_switch_stops_people_off, seeing.size, namesOf(seeing))
                } else {
                    pluralStringResource(
                        Res.plurals.location_location_switch_stops_people_paused,
                        seeing.size,
                        namesOf(seeing),
                        pausedUntil,
                    )
                },
            text = stringResource(Res.string.location_location_switch_stops_people_body),
        )
    }
    if (reminders > 0) {
        val then =
            if (pausedUntil == null) {
                Res.plurals.location_location_switch_stops_reminders_off
            } else {
                Res.plurals.location_location_switch_stops_reminders_paused
            }
        StopRow(
            icon = Res.drawable.ic_bell_plus,
            title = pluralStringResource(Res.plurals.location_location_switch_stops_reminders, reminders, reminders),
            text = pluralStringResource(then, reminders),
        )
    }
    if (switch.uses.integrations) {
        StopRow(
            icon = Res.drawable.ic_plug,
            title = stringResource(Res.string.location_location_switch_stops_integrations),
            text = stringResource(Res.string.location_location_switch_stops_integrations_body),
        )
    }
    if (switch.hidingLeavesTheRest) {
        QuietCallout(
            title = stringResource(Res.string.location_location_switch_stops_only_hide),
            text = stringResource(Res.string.location_location_switch_stops_only_hide_body),
            icon = Res.drawable.ic_eye,
            onClick = closeThen(onWhoSeesYou),
        )
    }
}

@Composable
private fun StopRow(
    icon: DrawableResource,
    title: String,
    text: String,
) = ScreenRow(
    title = title,
    supporting = text,
    lead = { Icon(icon, contentDescription = null, tint = NhaTheme.colors.foreground) },
    wrap = true,
)
