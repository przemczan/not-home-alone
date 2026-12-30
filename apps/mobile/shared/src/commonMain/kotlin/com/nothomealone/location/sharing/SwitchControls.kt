package com.nothomealone.location.sharing

import androidx.compose.runtime.Composable
import com.nothomealone.location.turnon.LocationUsesWords
import com.nothomealone.location.turnon.text
import com.nothomealone.location.ui.untilText
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_info
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_pause
import com.nothomealone.resources.ic_triangle_alert
import com.nothomealone.resources.location_location_switch_may_see_you
import com.nothomealone.resources.location_location_switch_nobody_sees
import com.nothomealone.resources.location_location_switch_nothing_needs_it
import com.nothomealone.resources.location_location_switch_off
import com.nothomealone.resources.location_location_switch_paused_body_nobody
import com.nothomealone.resources.location_location_switch_paused_until
import com.nothomealone.resources.location_location_switch_see_you
import com.nothomealone.resources.location_location_switch_turn_on_confirm_now
import com.nothomealone.resources.location_location_switch_used_both
import com.nothomealone.resources.location_location_switch_used_integrations
import com.nothomealone.resources.location_location_switch_used_reminders
import com.nothomealone.resources.location_location_switch_waiting_after_off
import com.nothomealone.resources.location_location_switch_waiting_after_pause
import com.nothomealone.resources.location_location_switch_waiting_both
import com.nothomealone.resources.location_location_switch_waiting_integrations
import com.nothomealone.resources.location_location_switch_waiting_reminders
import com.nothomealone.resources.location_location_switch_while_paused
import com.nothomealone.resources.location_phone_sharing_shared_device
import com.nothomealone.resources.location_phone_your_location_allow
import com.nothomealone.resources.location_phone_your_location_choosing_asks
import com.nothomealone.resources.location_phone_your_location_not_allowed_body
import com.nothomealone.resources.location_phone_your_location_not_allowed_title
import com.nothomealone.resources.location_phone_your_location_off
import com.nothomealone.resources.location_phone_your_location_still_sends_both
import com.nothomealone.resources.location_phone_your_location_still_sends_integrations
import com.nothomealone.resources.location_phone_your_location_still_sends_reminders
import com.nothomealone.resources.location_phone_your_location_then_see_you
import com.nothomealone.resources.location_your_location_nobody_sees
import com.nothomealone.ui.components.CalloutRow
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.WarningRow
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

private val used =
    LocationUsesWords(
        both = Res.plurals.location_location_switch_used_both,
        reminders = Res.plurals.location_location_switch_used_reminders,
        integrations = Res.string.location_location_switch_used_integrations,
    )

private val waiting =
    LocationUsesWords(
        both = Res.plurals.location_location_switch_waiting_both,
        reminders = Res.plurals.location_location_switch_waiting_reminders,
        integrations = Res.string.location_location_switch_waiting_integrations,
    )

private val stillSends =
    LocationUsesWords(
        both = Res.plurals.location_phone_your_location_still_sends_both,
        reminders = Res.plurals.location_phone_your_location_still_sends_reminders,
        integrations = Res.string.location_phone_your_location_still_sends_integrations,
    )

/** Under "Your location": who sees the member and what else uses their location, now or after the pause. */
@Composable
internal fun switchStateText(
    sharing: YourSharing,
    switch: OwnSwitch,
    timeZone: TimeZone,
): String {
    val seeing = sharing.seeing
    val pausedUntil = sharing.pausedUntil
    return when {
        switch.mode == YourLocationMode.Off -> {
            stringResource(Res.string.location_phone_your_location_off)
        }

        pausedUntil != null -> {
            val paused = stringResource(Res.string.location_location_switch_paused_until, untilText(pausedUntil, sharing.now, timeZone))
            val then =
                if (seeing.isEmpty()) {
                    stringResource(Res.string.location_location_switch_paused_body_nobody)
                } else {
                    pluralStringResource(Res.plurals.location_phone_your_location_then_see_you, seeing.size, namesOf(seeing))
                }
            "$paused. $then"
        }

        seeing.isEmpty() -> {
            val uses = switch.uses.text(used) ?: stringResource(Res.string.location_location_switch_nothing_needs_it)
            "${stringResource(Res.string.location_location_switch_nobody_sees)} $uses"
        }

        switch.notAllowed -> {
            stringResource(Res.string.location_location_switch_may_see_you, namesOf(seeing))
        }

        else -> {
            pluralStringResource(Res.plurals.location_location_switch_see_you, seeing.size, namesOf(seeing))
        }
    }
}

/**
 * The one location switch in "Your location", over what waits for it, or that this phone doesn't allow location. Turning
 * on is asked over this panel, so "Not now" comes back to it. Off asks first only when more than who sees the member stops.
 */
@Composable
internal fun SwitchControls(
    sharing: YourSharing,
    switch: OwnSwitch,
    busy: Boolean,
    actions: LocationSharingActions,
    links: YourLocationLinks,
) {
    val dock = LocalDockState.current
    val modes =
        YourLocationMode.entries.filter { mode ->
            when (mode) {
                YourLocationMode.On -> switch.mode == mode || switch.mayTurnOn

                // A pause ends by turning on, so those chosen earlier would see the member again without being named.
                YourLocationMode.Paused -> switch.mode != YourLocationMode.Off

                YourLocationMode.Off -> true
            }
        }
    // On a shared device nothing turns it on again.
    if (modes.size > 1) {
        ModeControl(sharing.mode, busy, modes) { mode ->
            when {
                mode == YourLocationMode.Paused -> {
                    dock.closeThen(links.onPause)
                }

                mode == switch.mode -> {}

                mode == YourLocationMode.On -> {
                    actions.onTurnOn()
                }

                switch.uses.any -> {
                    dock.closeThen(links.onTurnOff)
                }

                else -> {
                    dock.closeThen(actions.onTurnOff)
                }
            }
        }
    }
    if (!switch.mayTurnOn) PanelHint(stringResource(Res.string.location_phone_sharing_shared_device))
    if (switch.notAllowed) {
        WarningRow(
            title = stringResource(Res.string.location_phone_your_location_not_allowed_title),
            text = stringResource(Res.string.location_phone_your_location_not_allowed_body),
            icon = Res.drawable.ic_triangle_alert,
            onClick = closeThen(links.onAllowLocation),
            action = stringResource(Res.string.location_phone_your_location_allow),
        )
    }
    val waits = if (switch.mode == YourLocationMode.On) null else switch.uses.text(waiting)
    if (waits != null) {
        val startsAgain =
            if (switch.mode == YourLocationMode.Off) {
                Res.string.location_location_switch_waiting_after_off
            } else {
                Res.string.location_location_switch_waiting_after_pause
            }
        QuietCallout(waits, stringResource(startsAgain), Res.drawable.ic_clock)
    }
}

/** Over the people in "Who sees you": what choosing someone does while the location isn't on, or what it still serves with nobody chosen. */
@Composable
internal fun WhoSeesNote(
    sharing: YourSharing,
    switch: OwnSwitch,
    timeZone: TimeZone,
    onTurnOn: () -> Unit,
) {
    val pausedUntil = sharing.pausedUntil
    val stillSendsFor = if (switch.onWithNobody && !switch.notAllowed && switch.mayTurnOn) switch.uses.text(stillSends) else null
    when {
        pausedUntil != null -> {
            QuietCallout(
                title = stringResource(Res.string.location_location_switch_paused_until, untilText(pausedUntil, sharing.now, timeZone)),
                text = stringResource(Res.string.location_location_switch_while_paused),
                icon = Res.drawable.ic_pause,
                action = if (switch.mayTurnOn) stringResource(Res.string.location_location_switch_turn_on_confirm_now) else null,
                onClick = if (switch.mayTurnOn) onTurnOn else null,
            )
        }

        switch.mode == YourLocationMode.Off && switch.mayTurnOn -> {
            QuietCallout(
                title = stringResource(Res.string.location_location_switch_off),
                text = stringResource(Res.string.location_phone_your_location_choosing_asks),
                icon = Res.drawable.ic_map_pin,
            )
        }

        stillSendsFor != null -> {
            QuietCallout(stringResource(Res.string.location_your_location_nobody_sees), stillSendsFor, Res.drawable.ic_info)
        }
    }
    if (!switch.mayTurnOn) PanelHint(stringResource(Res.string.location_phone_sharing_shared_device))
}

/** A callout whose icon only pictures it. */
@Composable
internal fun QuietCallout(
    title: String,
    text: String,
    icon: DrawableResource,
    action: String? = null,
    onClick: (() -> Unit)? = null,
) = CalloutRow(title = title, text = text, action = action, onClick = onClick) {
    Icon(icon, contentDescription = null, tint = NhaTheme.colors.mutedForeground)
}
