package com.nothomealone.location.sharing

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.connections.ConnectionsActions
import com.nothomealone.location.connections.ConnectionsChoiceUiState
import com.nothomealone.location.connections.ConnectionsGoingOnSwitch
import com.nothomealone.location.connections.ConnectionsMeans
import com.nothomealone.location.connections.IntegrationsDecidedByParent
import com.nothomealone.location.connections.rememberConnectionsGoingOn
import com.nothomealone.location.connections.saveFailureText
import com.nothomealone.location.reminders.OwnLocationSwitch
import com.nothomealone.location.reminders.RemindersUiState
import com.nothomealone.location.reminders.stillSendsText
import com.nothomealone.location.turnon.TurnOnFor
import com.nothomealone.location.ui.untilText
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_bell_plus
import com.nothomealone.resources.ic_eye
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_maximize
import com.nothomealone.resources.ic_message_square
import com.nothomealone.resources.ic_plug
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.location_connections_know_title
import com.nothomealone.resources.location_map_controls_show_everyone
import com.nothomealone.resources.location_phone_family_map_only_map
import com.nothomealone.resources.location_phone_family_map_places_and_alerts
import com.nothomealone.resources.location_phone_family_map_your_history
import com.nothomealone.resources.location_phone_sharing_choose_others
import com.nothomealone.resources.location_phone_sharing_parents_always_see
import com.nothomealone.resources.location_phone_sharing_parents_see
import com.nothomealone.resources.location_phone_your_location_places_and_reminders
import com.nothomealone.resources.location_sharing_load_failed
import com.nothomealone.resources.location_sharing_status_view_only
import com.nothomealone.resources.location_sharing_status_view_only_body
import com.nothomealone.resources.location_states_paused_until
import com.nothomealone.resources.location_tabs_map
import com.nothomealone.resources.location_tabs_reminders
import com.nothomealone.resources.location_tabs_sharing
import com.nothomealone.resources.location_your_location_check_ins_go_to
import com.nothomealone.resources.location_your_location_check_ins_nobody
import com.nothomealone.resources.location_your_location_history_kept
import com.nothomealone.resources.location_your_location_history_kept_newest_only
import com.nothomealone.resources.location_your_location_mode_off
import com.nothomealone.resources.location_your_location_mode_on
import com.nothomealone.resources.location_your_location_mode_paused
import com.nothomealone.resources.location_your_location_nobody_sees
import com.nothomealone.resources.location_your_location_parent_decides
import com.nothomealone.resources.location_your_location_title
import com.nothomealone.resources.location_your_location_who_sees
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.closeThen
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** What the controls of Your location do: the map's screen wires them to the view model; tests pass only those they follow. */
internal class LocationSharingActions(
    /** "Try again" when the settings couldn't load. */
    val onRetry: () -> Unit = {},
    val onShareWith: (memberId: String, on: Boolean) -> Unit = { _, _ -> },
    val onCheckInRecipients: (memberIds: List<String>) -> Unit = {},
    val onPause: (PauseLength, LocalTime) -> Unit = { _, _ -> },
    /** Sharing goes on again, from paused or off. */
    val onTurnOn: () -> Unit = {},
    val onTurnOff: () -> Unit = {},
    val onShareForAWhile: (memberIds: List<String>, ShareLength, LocalTime) -> Unit = { _, _, _ -> },
    val onStopSharingForAWhile: (memberId: String) -> Unit = {},
    /** With the one location switch: this needs location on, so the member is asked to turn it on. */
    val onAskToTurnOn: (TurnOnFor) -> Unit = {},
    /** The switch "Use my location for my own reminders". */
    val onUseOwnLocation: (Boolean) -> Unit = {},
)

/** Where the rows of [yourLocationPanel] lead once it closed: another panel, a screen or the map. */
internal class YourLocationLinks(
    val onWhoSeesYou: () -> Unit,
    val onConnectionsKnow: () -> Unit,
    val onShareForAWhile: () -> Unit,
    val onPause: () -> Unit,
    /** Off, where more stops with it than who sees the member. */
    val onTurnOff: () -> Unit,
    /** The steps that let the app use this phone's location. */
    val onAllowLocation: () -> Unit,
    val onCheckInsGoTo: () -> Unit,
    val onHistory: (memberId: String) -> Unit,
    val onPlaces: () -> Unit,
    val onReminders: () -> Unit,
    val onShowEveryone: () -> Unit,
    val onOnlyMap: () -> Unit,
)

/** What connections may know of the member, for the panels where they share, pause or stop. */
internal class YourConnections(
    val uiState: ConnectionsChoiceUiState = ConnectionsChoiceUiState(),
    val means: ConnectionsMeans = ConnectionsMeans(),
    val actions: ConnectionsActions = ConnectionsActions(),
)

/**
 * The map's options, under the dock's dots. First On, Paused or Off, then in groups: Sharing, with who sees the member,
 * what [connections] know, whom their check-ins go to and their history; the family's [placeCount] places and the
 * member's [reminders]; and the map's own views. On and Off are done at once and [onClose] the panel. A Child without
 * control reads that a parent decides, and chooses here about the other Children; a member with view only gets no
 * control of what they don't share. With the one location [switch] it is about every use of their location, and what
 * integrations may know is chosen under "Who sees you".
 */
@Composable
internal fun yourLocationPanel(
    uiState: LocationSharingUiState,
    switch: OwnSwitch?,
    placeCount: Int,
    reminders: RemindersUiState,
    connections: YourConnections,
    timeZone: TimeZone,
    actions: LocationSharingActions,
    links: YourLocationLinks,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.location_your_location_title)
    val sharing = (uiState.sharing as? LoadState.Content)?.data
    val failed = uiState.sharing is LoadState.Error
    return DockPanel(key = "your-location", title = title, onClose = onClose) {
        PanelTitle(title, supporting = sharing?.let { stateText(it, switch, timeZone) })
        when {
            sharing != null -> {
                YourSharingControls(sharing, switch, reminders, connections, uiState.busy, timeZone, actions, links)
            }

            failed -> {
                PanelText(stringResource(Res.string.location_sharing_load_failed))
                OptionRow(stringResource(Res.string.mobile_states_try_again), Res.drawable.ic_refresh_cw, onClick = actions.onRetry)
            }

            else -> {
                PartLoading()
            }
        }
        PanelLabel(stringResource(Res.string.location_phone_your_location_places_and_reminders))
        OptionRow(
            text = stringResource(Res.string.location_phone_family_map_places_and_alerts),
            icon = Res.drawable.ic_map_pin,
            value = placeCount.takeIf { it > 0 }?.toString(),
            onClick = closeThen(links.onPlaces),
        )
        OptionRow(
            text = stringResource(Res.string.location_tabs_reminders),
            icon = Res.drawable.ic_bell_plus,
            value =
                reminders.list
                    ?.reminders
                    ?.size
                    ?.takeIf { it > 0 }
                    ?.toString(),
            onClick = closeThen(links.onReminders),
        )
        PanelLabel(stringResource(Res.string.location_tabs_map))
        OptionRow(
            text = stringResource(Res.string.location_map_controls_show_everyone),
            icon = Res.drawable.ic_users,
            onClick = closeThen(links.onShowEveryone),
        )
        OptionRow(
            text = stringResource(Res.string.location_phone_family_map_only_map),
            icon = Res.drawable.ic_maximize,
            onClick = closeThen(links.onOnlyMap),
        )
    }
}

/** What the title's second line says where the On / Paused / Off control doesn't say it all. */
@Composable
private fun stateText(
    sharing: YourSharing,
    switch: OwnSwitch?,
    timeZone: TimeZone,
): String? {
    val pausedUntil = sharing.pausedUntil
    return when {
        !sharing.canEdit -> stringResource(Res.string.location_sharing_status_view_only)
        sharing.childWithoutControl -> stringResource(Res.string.location_your_location_parent_decides)
        switch != null -> switchStateText(sharing, switch, timeZone)
        pausedUntil != null -> stringResource(Res.string.location_states_paused_until, untilText(pausedUntil, sharing.now, timeZone))
        else -> null
    }
}

@Composable
private fun YourSharingControls(
    sharing: YourSharing,
    switch: OwnSwitch?,
    reminders: RemindersUiState,
    connections: YourConnections,
    busy: Boolean,
    timeZone: TimeZone,
    actions: LocationSharingActions,
    links: YourLocationLinks,
) {
    if (!sharing.canEdit) {
        PanelText(stringResource(Res.string.location_sharing_status_view_only_body))
        SharingGroup(sharing, links) {
            if (!sharing.hasSwitch) ConnectionsRow(connections.uiState, closeThen(links.onConnectionsKnow))
        }
        return
    }
    if (sharing.childWithoutControl) {
        // Null from a server older than the one switch.
        val integrationsInSettings = sharing.settings.location != null
        // The choices under it have labels of their own.
        SharingGroup(sharing, links) {
            ParentsRow(sharing.parents)
            if (!integrationsInSettings) ConnectionsRow(connections.uiState, closeThen(links.onConnectionsKnow))
        }
        if (sharing.choosable.isNotEmpty()) {
            PanelLabel(stringResource(Res.string.location_phone_sharing_choose_others))
            WhoSeesRows(sharing, busy, timeZone, actions)
        }
        if (integrationsInSettings) IntegrationsDecidedByParent(connections.uiState)
        return
    }
    if (switch != null) {
        SwitchControls(sharing, switch, busy, actions, links)
        SharingGroup(sharing, links) {
            WhoSeesYouRow(sharing, links)
            if (switch.mayTurnOn) ShareForAWhileRow(closeThen(links.onShareForAWhile))
        }
        return
    }
    val dock = LocalDockState.current
    ModeControl(sharing.mode, busy) { mode ->
        when {
            // Paused again picks another end for the pause.
            mode == YourLocationMode.Paused -> {
                dock.closeThen(links.onPause)
            }

            // The state already chosen stays as it is: Off again would offer an Undo that turns sharing on.
            mode == sharing.mode -> {}

            else -> {
                dock.closeThen(if (mode == YourLocationMode.On) actions.onTurnOn else actions.onTurnOff)
            }
        }
    }
    // While sharing is on, the reminders use what is sent anyway.
    if (sharing.mode != YourLocationMode.On && reminders.offersOwnLocation) {
        OwnLocationSwitch(
            uiState = reminders,
            supporting = stillSendsText(reminders),
            // The snackbar that says what stops, and the steps it may need, show once the panel is gone.
            onUseOwnLocation = { on -> dock.closeThen { actions.onUseOwnLocation(on) } },
        )
    }
    // So does what connections know; once it goes on without sharing, the switch that ends it is at hand.
    val goingOn = rememberConnectionsGoingOn(connections.uiState).takeIf { sharing.mode != YourLocationMode.On }
    if (goingOn != null) ConnectionsGoingOnSwitch(goingOn, connections.uiState, connections.means, connections.actions)
    SharingGroup(sharing, links) {
        WhoSeesYouRow(sharing, links)
        if (goingOn == null) ConnectionsRow(connections.uiState, closeThen(links.onConnectionsKnow))
        ShareForAWhileRow(closeThen(links.onShareForAWhile))
    }
}

/** What others may see of the member: [whoSees], which differs by who they are, then their check-ins and their history. */
@Composable
private fun SharingGroup(
    sharing: YourSharing,
    links: YourLocationLinks,
    whoSees: @Composable () -> Unit,
) {
    PanelLabel(stringResource(Res.string.location_tabs_sharing))
    whoSees()
    if (sharing.canEdit) CheckInsRow(sharing, closeThen(links.onCheckInsGoTo))
    OptionRow(
        text = stringResource(Res.string.location_phone_family_map_your_history),
        icon = Res.drawable.ic_history,
        value = historyKept(sharing.settings.historyDays),
        onClick = closeThen { links.onHistory(sharing.me.id) },
    )
}

@Composable
private fun WhoSeesYouRow(
    sharing: YourSharing,
    links: YourLocationLinks,
) {
    // A Child a Parent lets decide is reminded what their Parents see, as the web's page says.
    if (sharing.childWithControl) PanelHint(stringResource(Res.string.location_phone_sharing_parents_see))
    val seeing = sharing.seeing
    OptionRow(
        text = stringResource(Res.string.location_your_location_who_sees),
        icon = Res.drawable.ic_eye,
        value = if (seeing.isEmpty()) stringResource(Res.string.location_your_location_nobody_sees) else null,
        trailing = if (seeing.isEmpty()) null else ({ MemberStack(seeing) }),
        onClick = closeThen(links.onWhoSeesYou),
    )
}

/** The way to "What connections know", where there is such a choice, with whether they may. */
@Composable
private fun ConnectionsRow(
    uiState: ConnectionsChoiceUiState,
    onClick: () -> Unit,
) {
    if (!uiState.offered) return
    val choice = uiState.known
    OptionRow(
        text = stringResource(Res.string.location_connections_know_title),
        icon = Res.drawable.ic_plug,
        value =
            choice?.let {
                stringResource(if (it.mayKnow) Res.string.location_your_location_mode_on else Res.string.location_your_location_mode_off)
            },
        onClick = onClick,
        modifier = Modifier.testTag("location-connections-row"),
    )
    // A change from the panel this one was behind.
    val failure = uiState.failure
    if (choice != null && failure != null) PanelError(stringResource(saveFailureText(failure, choice)))
}

@Composable
internal fun ModeControl(
    selected: YourLocationMode,
    busy: Boolean,
    modes: List<YourLocationMode> = YourLocationMode.entries,
    onMode: (YourLocationMode) -> Unit,
) {
    val labels =
        mapOf(
            YourLocationMode.On to stringResource(Res.string.location_your_location_mode_on),
            YourLocationMode.Paused to stringResource(Res.string.location_your_location_mode_paused),
            YourLocationMode.Off to stringResource(Res.string.location_your_location_mode_off),
        )
    SegmentedControl(
        options = modes,
        selected = selected,
        onSelectedChange = onMode,
        optionLabel = { labels.getValue(it) },
        enabled = !busy,
        modifier = Modifier.testTag("location-your-mode"),
    )
}

/** The Parents of a Child without control, who always see them. */
@Composable
private fun ParentsRow(parents: List<Member>) {
    if (parents.isEmpty()) return
    ScreenRow(
        title = namesOf(parents),
        supporting = pluralStringResource(Res.plurals.location_phone_sharing_parents_always_see, parents.size),
        lead = { MemberStack(parents) },
    )
}

@Composable
private fun CheckInsRow(
    sharing: YourSharing,
    onClick: () -> Unit,
) {
    val recipients = sharing.others.filter { it.id in sharing.settings.checkInRecipients }
    OptionRow(
        text = stringResource(Res.string.location_your_location_check_ins_go_to),
        icon = Res.drawable.ic_message_square,
        value = if (recipients.isEmpty()) stringResource(Res.string.location_your_location_check_ins_nobody) else namesOf(recipients),
        onClick = onClick,
    )
}

@Composable
private fun historyKept(historyDays: Int): String =
    if (historyDays == 0) {
        stringResource(Res.string.location_your_location_history_kept_newest_only)
    } else {
        pluralStringResource(Res.plurals.location_your_location_history_kept, historyDays, historyDays)
    }
