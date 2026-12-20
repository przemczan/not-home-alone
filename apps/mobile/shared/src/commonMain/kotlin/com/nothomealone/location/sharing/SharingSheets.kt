package com.nothomealone.location.sharing

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.location.ui.untilText
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_sharing_delete_dialog_backups
import com.nothomealone.resources.location_sharing_delete_dialog_body
import com.nothomealone.resources.location_sharing_delete_dialog_cancel
import com.nothomealone.resources.location_sharing_delete_dialog_confirm
import com.nothomealone.resources.location_sharing_delete_dialog_title
import com.nothomealone.resources.location_sharing_pause_dialog_cancel
import com.nothomealone.resources.location_sharing_pause_dialog_confirm
import com.nothomealone.resources.location_sharing_pause_dialog_description
import com.nothomealone.resources.location_sharing_pause_dialog_description_nobody
import com.nothomealone.resources.location_sharing_pause_dialog_hour
import com.nothomealone.resources.location_sharing_pause_dialog_hour_until
import com.nothomealone.resources.location_sharing_pause_dialog_time
import com.nothomealone.resources.location_sharing_pause_dialog_title
import com.nothomealone.resources.location_sharing_pause_dialog_until_time
import com.nothomealone.resources.location_sharing_temporary_dialog_already_see
import com.nothomealone.resources.location_sharing_temporary_dialog_cancel
import com.nothomealone.resources.location_sharing_temporary_dialog_confirm
import com.nothomealone.resources.location_sharing_temporary_dialog_confirm_nobody
import com.nothomealone.resources.location_sharing_temporary_dialog_description
import com.nothomealone.resources.location_sharing_temporary_dialog_everyone_sees
import com.nothomealone.resources.location_sharing_temporary_dialog_for
import com.nothomealone.resources.location_sharing_temporary_dialog_hour
import com.nothomealone.resources.location_sharing_temporary_dialog_pick_someone
import com.nothomealone.resources.location_sharing_temporary_dialog_until
import com.nothomealone.resources.location_sharing_temporary_dialog_until_stopped
import com.nothomealone.resources.location_sharing_temporary_dialog_until_time
import com.nothomealone.resources.location_sharing_temporary_dialog_with
import com.nothomealone.resources.location_sharing_temporary_title
import com.nothomealone.settings.Choice
import com.nothomealone.settings.ChoiceList
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogButtons
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TimeField
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * Design 3.2: pause for an hour or until a time on the phone's clock; sharing starts again by itself then. Those
 * who see the member are named, as they see "Paused until …". The screen closes the sheet once the pause is
 * saved; closed otherwise, it opens again on an hour. [snackbar] shows a failure over its foot.
 */
@Composable
internal fun PauseSheet(
    state: BottomSheetState,
    sharing: YourSharing,
    busy: Boolean,
    timeZone: TimeZone,
    snackbar: SnackbarHostState,
    onPause: (PauseLength, LocalTime) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val now = sharing.now
    var length by remember { mutableStateOf(PauseLength.Hour) }
    var time by remember { mutableStateOf(defaultUntilTime(now, timeZone)) }
    val seeing = sharing.seeing
    BottomSheet(
        state = state,
        onDismiss = {
            length = PauseLength.Hour
            time = defaultUntilTime(now, timeZone)
        },
        title = stringResource(Res.string.location_sharing_pause_dialog_title),
        snackbar = snackbar,
        footer = {
            SheetButtons(
                cancel = stringResource(Res.string.location_sharing_pause_dialog_cancel),
                confirm =
                    stringResource(
                        Res.string.location_sharing_pause_dialog_confirm,
                        untilText(pauseEnd(length, time, now, timeZone), now, timeZone),
                    ),
                enabled = !busy,
                onCancel = { scope.launch { state.hide() } },
                onConfirm = { onPause(length, time) },
                modifier = Modifier.testTag("location-pause-confirm"),
            )
        },
    ) {
        SheetDescription(
            if (seeing.isEmpty()) {
                stringResource(Res.string.location_sharing_pause_dialog_description_nobody)
            } else {
                pluralStringResource(Res.plurals.location_sharing_pause_dialog_description, seeing.size, namesOf(seeing))
            },
        )
        ChoiceList(
            choices =
                listOf(
                    Choice(
                        value = PauseLength.Hour,
                        title = stringResource(Res.string.location_sharing_pause_dialog_hour),
                        supportingText =
                            stringResource(
                                Res.string.location_sharing_pause_dialog_hour_until,
                                untilText(pauseEnd(PauseLength.Hour, time, now, timeZone), now, timeZone),
                            ),
                    ),
                    Choice(value = PauseLength.UntilTime, title = stringResource(Res.string.location_sharing_pause_dialog_until_time)),
                ),
            selected = length,
            onChoose = { length = it },
        )
        if (length == PauseLength.UntilTime) {
            TimeField(
                label = stringResource(Res.string.location_sharing_pause_dialog_time),
                time = time,
                onTimeChange = { time = it },
                modifier = Modifier.padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            )
        }
    }
}

/**
 * Design 3.4: "Share my location for a while" with members picked among those not seeing the member yet, for an
 * hour, until a time, or until the member ends it with End on its row. The screen closes the sheet once it is
 * made; closed otherwise, it opens again with nobody picked.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ShareForAWhileSheet(
    state: BottomSheetState,
    sharing: YourSharing,
    busy: Boolean,
    timeZone: TimeZone,
    snackbar: SnackbarHostState,
    onShare: (memberIds: List<String>, ShareLength, LocalTime) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val candidates = sharing.shareForAWhileCandidates
    val alreadySeeing = sharing.alreadySeeing
    var picked by remember { mutableStateOf(emptyList<String>()) }
    var length by remember { mutableStateOf(ShareLength.Hour) }
    var time by remember { mutableStateOf(defaultUntilTime(sharing.now, timeZone)) }
    var tried by remember { mutableStateOf(false) }
    val pickedMembers = candidates.filter { it.id in picked }
    val lengthLabels =
        mapOf(
            ShareLength.Hour to stringResource(Res.string.location_sharing_temporary_dialog_hour),
            ShareLength.UntilTime to stringResource(Res.string.location_sharing_temporary_dialog_until_time),
            ShareLength.UntilStopped to stringResource(Res.string.location_sharing_temporary_dialog_until_stopped),
        )
    BottomSheet(
        state = state,
        onDismiss = {
            picked = emptyList()
            length = ShareLength.Hour
            time = defaultUntilTime(sharing.now, timeZone)
            tried = false
        },
        title = stringResource(Res.string.location_sharing_temporary_title),
        snackbar = snackbar,
        footer = {
            SheetButtons(
                cancel = stringResource(Res.string.location_sharing_temporary_dialog_cancel),
                confirm =
                    if (pickedMembers.isEmpty()) {
                        stringResource(Res.string.location_sharing_temporary_dialog_confirm_nobody)
                    } else {
                        stringResource(Res.string.location_sharing_temporary_dialog_confirm, namesOf(pickedMembers))
                    },
                enabled = !busy && candidates.isNotEmpty(),
                onCancel = { scope.launch { state.hide() } },
                onConfirm = {
                    tried = true
                    onShare(pickedMembers.map { it.id }, length, time)
                },
                modifier = Modifier.testTag("location-share-confirm"),
            )
        },
    ) {
        SheetDescription(stringResource(Res.string.location_sharing_temporary_dialog_description))
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            Field(
                label = stringResource(Res.string.location_sharing_temporary_dialog_with),
                hint =
                    when {
                        candidates.isEmpty() -> {
                            stringResource(Res.string.location_sharing_temporary_dialog_everyone_sees)
                        }

                        alreadySeeing.isNotEmpty() -> {
                            pluralStringResource(
                                Res.plurals.location_sharing_temporary_dialog_already_see,
                                alreadySeeing.size,
                                namesOf(alreadySeeing),
                            )
                        }

                        else -> {
                            null
                        }
                    },
                error =
                    stringResource(
                        Res.string.location_sharing_temporary_dialog_pick_someone,
                    ).takeIf { tried && pickedMembers.isEmpty() },
            ) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                    candidates.forEach { member ->
                        MemberChip(
                            member = member,
                            selected = member.id in picked,
                            onSelectedChange = { on -> picked = toggled(picked, member.id, on) },
                        )
                    }
                }
            }
            Field(label = stringResource(Res.string.location_sharing_temporary_dialog_for)) {
                SegmentedControl(
                    options = ShareLength.entries,
                    selected = length,
                    onSelectedChange = { length = it },
                    optionLabel = { lengthLabels.getValue(it) },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            if (length == ShareLength.UntilTime) {
                TimeField(
                    label = stringResource(Res.string.location_sharing_temporary_dialog_until),
                    time = time,
                    onTimeChange = { time = it },
                )
            }
        }
    }
}

/**
 * Design 3.5: "Delete your location history?", saying what backups still hold. Cancel, Back and the scrim keep it.
 */
@Composable
internal fun DeleteHistoryDialog(
    visible: Boolean,
    busy: Boolean,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    Dialog(
        visible = visible,
        title = stringResource(Res.string.location_sharing_delete_dialog_title),
        onDismissRequest = onDismiss,
    ) {
        DialogText(stringResource(Res.string.location_sharing_delete_dialog_body), Modifier.padding(bottom = NhaSpacing.space3))
        DialogText(stringResource(Res.string.location_sharing_delete_dialog_backups), Modifier.padding(bottom = NhaSpacing.space5))
        DialogButtons {
            Button(
                text = stringResource(Res.string.location_sharing_delete_dialog_cancel),
                onClick = onDismiss,
                variant = ButtonVariant.Ghost,
            )
            Button(
                text = stringResource(Res.string.location_sharing_delete_dialog_confirm),
                onClick = onConfirm,
                variant = ButtonVariant.Danger,
                // A save still running finishes first.
                enabled = !busy,
                modifier = Modifier.testTag("location-delete-history-confirm"),
            )
        }
    }
}

@Composable
private fun DialogText(
    text: String,
    modifier: Modifier,
) {
    Text(text = text, style = NhaTheme.typography.body, color = NhaTheme.colors.mutedForeground, modifier = modifier)
}

/** The line under a sheet's title, as the design's `.sh-desc`. */
@Composable
private fun SheetDescription(text: String) {
    Text(
        text = text,
        style = NhaTheme.typography.bodySm,
        color = NhaTheme.colors.mutedForeground,
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
    )
}

/** A sheet's foot: Cancel beside the act, which waits while not [enabled]. */
@Composable
private fun SheetButtons(
    cancel: String,
    confirm: String,
    enabled: Boolean,
    onCancel: () -> Unit,
    onConfirm: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
        Button(text = cancel, onClick = onCancel, variant = ButtonVariant.Secondary)
        Button(text = confirm, onClick = onConfirm, enabled = enabled, modifier = modifier.weight(1f))
    }
}
