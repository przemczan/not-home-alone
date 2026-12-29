package com.nothomealone.location.connections

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.data.UnknownBecause
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_circle_help
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_eye
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_plug
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.resources.ic_wifi_off
import com.nothomealone.resources.location_connections_know_allow
import com.nothomealone.resources.location_connections_know_allow_then_too
import com.nothomealone.resources.location_connections_know_load_failed
import com.nothomealone.resources.location_connections_know_offline
import com.nothomealone.resources.location_connections_know_own
import com.nothomealone.resources.location_connections_know_parent_decides
import com.nothomealone.resources.location_connections_know_retry
import com.nothomealone.resources.location_connections_know_title
import com.nothomealone.resources.location_connections_know_unknown_app_too_old_body
import com.nothomealone.resources.location_connections_know_unknown_app_too_old_title
import com.nothomealone.resources.location_connections_know_unknown_location_off_body
import com.nothomealone.resources.location_connections_know_unknown_location_off_title
import com.nothomealone.resources.location_connections_know_unknown_no_app_body
import com.nothomealone.resources.location_connections_know_unknown_no_app_title
import com.nothomealone.resources.location_connections_know_unknown_no_place_body
import com.nothomealone.resources.location_connections_know_unknown_no_place_choose
import com.nothomealone.resources.location_connections_know_unknown_no_place_parent_chooses
import com.nothomealone.resources.location_connections_know_unknown_no_place_title
import com.nothomealone.resources.location_connections_know_unknown_no_recent_position_body
import com.nothomealone.resources.location_connections_know_unknown_no_recent_position_title
import com.nothomealone.resources.location_connections_know_unknown_not_sharing_title
import com.nothomealone.resources.location_connections_know_unknown_view_only_body
import com.nothomealone.resources.location_connections_know_unknown_view_only_title
import com.nothomealone.resources.location_connections_know_unknown_waiting_for_phone_body
import com.nothomealone.resources.location_connections_know_unknown_waiting_for_phone_title
import com.nothomealone.resources.location_connections_know_unknown_when_not_sharing
import com.nothomealone.ui.components.CalloutRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.NoteRow
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** What the controls of the member's own choice do: the map's screen wires them; tests pass only those they follow. */
internal class ConnectionsActions(
    /** "Try again" when the choice couldn't load. */
    val onRetry: () -> Unit = {},
    /** Saves the choice: off, or back on where the member said yes to all of it before. */
    val onChange: (Boolean) -> Unit = {},
    /** Opens the offer, which says what a yes covers. */
    val onOffer: () -> Unit = {},
    /** Opens the permission steps, once the member said yes. */
    val onOpenSteps: () -> Unit = {},
    val onOpenLocationSettings: () -> Unit = {},
)

/** What the member and their phone may do about the choice, beside the choice itself. */
internal data class ConnectionsMeans(
    /** A Child's earlier yes may have been a Parent's, so it isn't called theirs. */
    val isChild: Boolean = false,
    /** A Parent with edit, who ticks places for connections. */
    val mayTickPlaces: Boolean = false,
    val offline: Boolean = false,
    /** This phone's Location is switched off. */
    val locationOff: Boolean = false,
    /** Location is granted to the app on this phone. */
    val locationAllowed: Boolean = true,
)

/**
 * What connections know: whether they may know which ticked places the member is at, what they are told now or why that is
 * "unknown", and what they learn (docs/integrations/design/places-for-connections.html, S.know). Turning it on opens the
 * offer, as a yes covers sending without sharing too. Null where there is no such choice, as on an older server.
 */
@Composable
internal fun connectionsKnowPanel(
    uiState: ConnectionsChoiceUiState,
    means: ConnectionsMeans,
    actions: ConnectionsActions,
    onOpenPlaces: () -> Unit,
    onClose: () -> Unit,
): DockPanel? {
    if (uiState.choice is LoadState.Content && uiState.known == null) return null
    val title = stringResource(Res.string.location_connections_know_title)
    return DockPanel(key = "connections-know", title = title, onClose = onClose) {
        PanelTitle(title)
        val choice = uiState.known
        when {
            choice != null -> {
                OwnChoice(uiState, choice, means, actions, onOpenPlaces)
            }

            uiState.choice is LoadState.Error -> {
                PanelText(stringResource(Res.string.location_connections_know_load_failed))
                OptionRow(
                    text = stringResource(Res.string.location_connections_know_retry),
                    icon = Res.drawable.ic_refresh_cw,
                    onClick = actions.onRetry,
                )
            }

            else -> {
                PartLoading()
            }
        }
    }
}

@Composable
private fun OwnChoice(
    uiState: ConnectionsChoiceUiState,
    choice: ConnectionsChoice,
    means: ConnectionsMeans,
    actions: ConnectionsActions,
    onOpenPlaces: () -> Unit,
) {
    OptionSwitchRow(
        text = stringResource(Res.string.location_connections_know_own),
        icon = Res.drawable.ic_plug,
        checked = choice.mayKnow,
        enabled = !choice.parentDecides && !uiState.busy && !means.offline,
        onCheckedChange = { on -> if (on) actions.onOffer() else actions.onChange(false) },
        modifier = Modifier.testTag("location-connections-switch"),
    )
    uiState.failure?.let { PanelError(stringResource(saveFailureText(it, choice))) }
    when {
        choice.parentDecides -> NoteRow(stringResource(Res.string.location_connections_know_parent_decides), Res.drawable.ic_lock)
        means.offline -> NoteRow(stringResource(Res.string.location_connections_know_offline), Res.drawable.ic_wifi_off)
    }
    // What was loaded before a failed load may no longer be what they are told.
    val current = (uiState.choice as? LoadState.Content)?.staleError == null
    if (choice.mayKnow && choice.connections.isNotEmpty() && current) ToldNow(choice, means, actions, onOpenPlaces)
    PanelHint("${learnText(choice)} ${toldText(choice)}")
}

/** What connections are told now, or why it is "unknown" with the way to change that; and an earlier yes to widen. */
@Composable
private fun ToldNow(
    choice: ConnectionsChoice,
    means: ConnectionsMeans,
    actions: ConnectionsActions,
    onOpenPlaces: () -> Unit,
) {
    val onAllow = actions.onOffer.takeUnless { means.offline }
    when (val because = choice.unknownBecause) {
        null -> {
            toldNowNote(choice)?.let { NoteRow(it, Res.drawable.ic_map_pin) }
        }

        UnknownBecause.NoPlaceTicked -> {
            NoPlaceTicked(means.mayTickPlaces, onOpenPlaces)
            return
        }

        UnknownBecause.NotSharing -> {
            WhyUnknown(
                title = Res.string.location_connections_know_unknown_not_sharing_title,
                text = stringResource(earlierYesText(means.isChild)),
                icon = Res.drawable.ic_circle_help,
                action = stringResource(Res.string.location_connections_know_allow).takeIf { choice.isEarlierYes },
                onClick = onAllow.takeIf { choice.isEarlierYes },
            )
            return
        }

        else -> {
            val words = unknownWords.getValue(because)
            WhyUnknown(words.title, stringResource(words.text), words.icon, onClick = phoneFix(because, means, actions))
        }
    }
    if (choice.isEarlierYes) {
        NoteRow(
            text = stringResource(Res.string.location_connections_know_unknown_when_not_sharing),
            icon = Res.drawable.ic_circle_help,
            supporting = stringResource(Res.string.location_connections_know_allow_then_too),
            onClick = onAllow,
        )
    }
}

/** Where a tap on why it is "unknown" leads, when this phone is what keeps connections from knowing; null otherwise. */
@Composable
private fun phoneFix(
    because: UnknownBecause,
    means: ConnectionsMeans,
    actions: ConnectionsActions,
): (() -> Unit)? =
    when {
        because != UnknownBecause.LocationOff && because != UnknownBecause.WaitingForPhone -> null
        !means.locationAllowed -> closeThen(actions.onOpenSteps)
        means.locationOff -> closeThen(actions.onOpenLocationSettings)
        else -> null
    }

@Composable
private fun NoPlaceTicked(
    mayTickPlaces: Boolean,
    onOpenPlaces: () -> Unit,
) {
    val text = stringResource(Res.string.location_connections_know_unknown_no_place_body)
    val parentChooses = stringResource(Res.string.location_connections_know_unknown_no_place_parent_chooses)
    WhyUnknown(
        title = Res.string.location_connections_know_unknown_no_place_title,
        text = if (mayTickPlaces) text else "$text $parentChooses",
        icon = Res.drawable.ic_map_pin,
        action = stringResource(Res.string.location_connections_know_unknown_no_place_choose).takeIf { mayTickPlaces },
        onClick = closeThen(onOpenPlaces).takeIf { mayTickPlaces },
    )
}

@Composable
private fun WhyUnknown(
    title: StringResource,
    text: String,
    icon: DrawableResource,
    action: String? = null,
    onClick: (() -> Unit)? = null,
) = CalloutRow(title = stringResource(title), text = text, action = action, onClick = onClick) {
    Icon(icon, contentDescription = null, tint = NhaTheme.colors.mutedForeground)
}

private class UnknownWords(
    val title: StringResource,
    val text: StringResource,
    val icon: DrawableResource,
)

/** Why it is "unknown", for the reasons that lie with the phone or the member's permission. */
private val unknownWords: Map<UnknownBecause, UnknownWords> =
    mapOf(
        UnknownBecause.ViewOnly to
            UnknownWords(
                Res.string.location_connections_know_unknown_view_only_title,
                Res.string.location_connections_know_unknown_view_only_body,
                Res.drawable.ic_eye,
            ),
        UnknownBecause.NoApp to
            UnknownWords(
                Res.string.location_connections_know_unknown_no_app_title,
                Res.string.location_connections_know_unknown_no_app_body,
                Res.drawable.ic_smartphone,
            ),
        UnknownBecause.AppTooOld to
            UnknownWords(
                Res.string.location_connections_know_unknown_app_too_old_title,
                Res.string.location_connections_know_unknown_app_too_old_body,
                Res.drawable.ic_refresh_cw,
            ),
        UnknownBecause.WaitingForPhone to
            UnknownWords(
                Res.string.location_connections_know_unknown_waiting_for_phone_title,
                Res.string.location_connections_know_unknown_waiting_for_phone_body,
                Res.drawable.ic_smartphone,
            ),
        UnknownBecause.LocationOff to
            UnknownWords(
                Res.string.location_connections_know_unknown_location_off_title,
                Res.string.location_connections_know_unknown_location_off_body,
                Res.drawable.ic_map_pin,
            ),
        UnknownBecause.NoRecentPosition to
            UnknownWords(
                Res.string.location_connections_know_unknown_no_recent_position_title,
                Res.string.location_connections_know_unknown_no_recent_position_body,
                Res.drawable.ic_clock,
            ),
    )
