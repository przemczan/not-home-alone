package com.nothomealone.location.sharing

import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.location.connections.ConnectionsGoingOnSwitch
import com.nothomealone.location.connections.rememberConnectionsGoingOn
import com.nothomealone.location.reminders.OwnLocationSwitch
import com.nothomealone.location.reminders.RemindersUiState
import com.nothomealone.location.reminders.stillSendsText
import com.nothomealone.location.ui.untilText
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_pause
import com.nothomealone.resources.ic_timer
import com.nothomealone.resources.location_location_switch_pause_body
import com.nothomealone.resources.location_location_switch_pause_title
import com.nothomealone.resources.location_phone_sharing_another_time
import com.nothomealone.resources.location_phone_sharing_pause_text
import com.nothomealone.resources.location_phone_sharing_pause_text_nobody
import com.nothomealone.resources.location_phone_sharing_save
import com.nothomealone.resources.location_sharing_check_ins_description
import com.nothomealone.resources.location_sharing_pause_dialog_confirm
import com.nothomealone.resources.location_sharing_pause_dialog_hour
import com.nothomealone.resources.location_sharing_pause_dialog_hour_until
import com.nothomealone.resources.location_sharing_pause_dialog_title
import com.nothomealone.resources.location_sharing_temporary_dialog_already_see
import com.nothomealone.resources.location_sharing_temporary_dialog_confirm
import com.nothomealone.resources.location_sharing_temporary_dialog_confirm_nobody
import com.nothomealone.resources.location_sharing_temporary_dialog_description
import com.nothomealone.resources.location_sharing_temporary_dialog_everyone_sees
import com.nothomealone.resources.location_sharing_temporary_dialog_for
import com.nothomealone.resources.location_sharing_temporary_dialog_hour
import com.nothomealone.resources.location_sharing_temporary_dialog_pick_someone
import com.nothomealone.resources.location_sharing_temporary_dialog_until_stopped
import com.nothomealone.resources.location_sharing_temporary_dialog_until_time
import com.nothomealone.resources.location_sharing_temporary_dialog_with
import com.nothomealone.resources.location_sharing_temporary_title
import com.nothomealone.resources.location_sharing_who_sees_nobody
import com.nothomealone.resources.location_your_location_check_ins_go_to
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.components.TimeWheel
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** The ends a pause offers: an hour, the next [pausePreset], or a time of the member's own. */
private enum class PauseEndChoice { Hour, Preset, Other }

/**
 * Pause sharing: for an hour, until a time that suits the day, or another one; sharing starts again by itself then. It
 * names those who see the member, as they see "Paused until …", and holds the switches for the member's own [reminders]
 * and for [connections], which the pause leaves as they are. With the one location [switch] they wait too, so it says all
 * that stops until then instead.
 */
@Composable
internal fun pausePanel(
    sharing: YourSharing,
    switch: OwnSwitch?,
    reminders: RemindersUiState,
    connections: YourConnections,
    busy: Boolean,
    timeZone: TimeZone,
    onPause: (PauseLength, LocalTime) -> Unit,
    onUseOwnLocation: (Boolean) -> Unit,
    onWhoSeesYou: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val now = sharing.now
    var choice by remember { mutableStateOf(PauseEndChoice.Hour) }
    // As it was when the panel opened: the choice must not change while the member looks at it.
    val preset = remember { pausePreset(now, timeZone) }
    var other by remember { mutableStateOf(defaultUntilTime(now, timeZone)) }
    val length = if (choice == PauseEndChoice.Hour) PauseLength.Hour else PauseLength.UntilTime
    val time = if (choice == PauseEndChoice.Preset) preset else other
    val until = untilText(pauseEnd(length, time, now, timeZone), now, timeZone)
    val goingOn = rememberConnectionsGoingOn(connections.uiState)
    val title =
        stringResource(
            if (switch == null) Res.string.location_sharing_pause_dialog_title else Res.string.location_location_switch_pause_title,
        )
    return DockPanel(
        key = "pause-sharing",
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.location_sharing_pause_dialog_confirm, until),
                icon = Res.drawable.ic_pause,
                busy = busy,
                onClick = { onPause(length, time) },
            )
        },
    ) {
        PanelTitle(title, supporting = if (switch == null) null else stringResource(Res.string.location_location_switch_pause_body))
        if (switch == null) PausedForPeopleText(sharing.seeing)
        EndChips(
            choices = PauseEndChoice.entries,
            selected = choice,
            onSelect = { choice = it },
            label = {
                when (it) {
                    PauseEndChoice.Hour -> {
                        stringResource(Res.string.location_sharing_pause_dialog_hour)
                    }

                    PauseEndChoice.Preset -> {
                        stringResource(
                            Res.string.location_sharing_pause_dialog_hour_until,
                            untilText(nextTimeOfDay(preset, now, timeZone), now, timeZone),
                        )
                    }

                    PauseEndChoice.Other -> {
                        stringResource(Res.string.location_phone_sharing_another_time)
                    }
                }
            },
        )
        if (choice == PauseEndChoice.Other) EndTime(other, onTimeChange = { other = it })
        if (switch != null) {
            WhatStops(sharing, switch, pausedUntil = until, onWhoSeesYou)
            return@DockPanel
        }
        if (reminders.offersOwnLocation) OwnLocationSwitch(reminders, stillSendsText(reminders), onUseOwnLocation)
        if (goingOn != null) ConnectionsGoingOnSwitch(goingOn, connections.uiState, connections.means, connections.actions)
    }
}

@Composable
private fun PausedForPeopleText(seeing: List<Member>) =
    PanelText(
        if (seeing.isEmpty()) {
            stringResource(Res.string.location_phone_sharing_pause_text_nobody)
        } else {
            pluralStringResource(Res.plurals.location_phone_sharing_pause_text, seeing.size, namesOf(seeing))
        },
    )

/**
 * Share for a while: with whom, among those who don't see the member yet, and for an hour, until a time, or until the
 * member stops it in Who sees you.
 */
@Composable
internal fun shareForAWhilePanel(
    sharing: YourSharing,
    busy: Boolean,
    timeZone: TimeZone,
    onShare: (memberIds: List<String>, ShareLength, LocalTime) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val candidates = sharing.shareForAWhileCandidates
    var picked by remember { mutableStateOf(listOfNotNull(candidates.singleOrNull()?.id)) }
    var length by remember { mutableStateOf(ShareLength.Hour) }
    var time by remember { mutableStateOf(defaultUntilTime(sharing.now, timeZone)) }
    var tried by remember { mutableStateOf(false) }
    val pickedMembers = candidates.filter { it.id in picked }
    val title = stringResource(Res.string.location_sharing_temporary_title)
    return DockPanel(
        key = "share-for-a-while",
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text =
                    if (pickedMembers.isEmpty()) {
                        stringResource(Res.string.location_sharing_temporary_dialog_confirm_nobody)
                    } else {
                        stringResource(Res.string.location_sharing_temporary_dialog_confirm, namesOf(pickedMembers))
                    },
                icon = Res.drawable.ic_timer,
                enabled = candidates.isNotEmpty(),
                busy = busy,
                onClick = {
                    tried = true
                    if (pickedMembers.isNotEmpty()) onShare(pickedMembers.map { it.id }, length, time)
                },
            )
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.location_sharing_temporary_dialog_description))
        PanelLabel(stringResource(Res.string.location_sharing_temporary_dialog_with))
        ChipGroup {
            candidates.forEach { member ->
                MemberChip(
                    member = member,
                    selected = member.id in picked,
                    onSelectedChange = { on -> picked = toggled(picked, member.id, on) },
                )
            }
        }
        if (tried && pickedMembers.isEmpty()) {
            PanelError(stringResource(Res.string.location_sharing_temporary_dialog_pick_someone))
        }
        AlreadySeeing(sharing)
        PanelLabel(stringResource(Res.string.location_sharing_temporary_dialog_for))
        EndChips(
            choices = ShareLength.entries,
            selected = length,
            onSelect = { length = it },
            label = {
                stringResource(
                    when (it) {
                        ShareLength.Hour -> Res.string.location_sharing_temporary_dialog_hour
                        ShareLength.UntilTime -> Res.string.location_sharing_temporary_dialog_until_time
                        ShareLength.UntilStopped -> Res.string.location_sharing_temporary_dialog_until_stopped
                    },
                )
            },
        )
        if (length == ShareLength.UntilTime) EndTime(time, onTimeChange = { time = it })
    }
}

@Composable
private fun AlreadySeeing(sharing: YourSharing) {
    val already = sharing.alreadySeeing
    when {
        sharing.shareForAWhileCandidates.isEmpty() -> {
            PanelHint(stringResource(Res.string.location_sharing_temporary_dialog_everyone_sees))
        }

        already.isNotEmpty() -> {
            PanelHint(pluralStringResource(Res.plurals.location_sharing_temporary_dialog_already_see, already.size, namesOf(already)))
        }
    }
}

@Composable
private fun <T> EndChips(
    choices: List<T>,
    selected: T,
    onSelect: (T) -> Unit,
    label: @Composable (T) -> String,
) {
    ChipGroup {
        choices.forEach { choice ->
            ChoiceChip(text = label(choice), selected = choice == selected, onSelectedChange = { onSelect(choice) }, onlyOne = true)
        }
    }
}

/** The time a pause or a share ends at, on the phone's clock. */
@Composable
private fun EndTime(
    time: LocalTime,
    onTimeChange: (LocalTime) -> Unit,
) {
    TimeWheel(
        hour = time.hour,
        minute = time.minute,
        onTimeChange = { hour, minute -> onTimeChange(LocalTime(hour, minute)) },
        modifier = Modifier.padding(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space2),
    )
}

/**
 * Check-ins go to: the members picked each time the member checks in, unless they pick others. Save keeps them, and
 * closing with another choice asks first.
 */
@Composable
internal fun checkInsGoToPanel(
    sharing: YourSharing,
    busy: Boolean,
    onSave: (memberIds: List<String>) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val saved = remember { sharing.settings.checkInRecipients }
    var picked by remember { mutableStateOf(saved) }
    val title = stringResource(Res.string.location_your_location_check_ins_go_to)
    return DockPanel(
        key = "check-ins-go-to",
        title = title,
        onClose = onClose,
        hasUnsavedChanges = picked.toSet() != saved.toSet(),
        row = {
            DockButtonRow(
                text = stringResource(Res.string.location_phone_sharing_save),
                enabled = sharing.others.isNotEmpty(),
                busy = busy,
                onClick = { onSave(picked) },
            )
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.location_sharing_check_ins_description))
        if (sharing.others.isEmpty()) PanelText(stringResource(Res.string.location_sharing_who_sees_nobody))
        sharing.others.forEach { member ->
            PickRow(
                text = member.displayName,
                picked = member.id in picked,
                onPick = { picked = toggled(picked, member.id, on = member.id !in picked) },
                lead = { MemberAvatar(member, AvatarSize.Sm) },
                modifier = Modifier.testTag("location-check-ins-to-${member.id}"),
            )
        }
    }
}
