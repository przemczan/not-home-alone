package com.nothomealone.location.checkin

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.CheckInText
import com.nothomealone.location.sharing.MemberChip
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_send
import com.nothomealone.resources.location_check_in_chat_not_allowed
import com.nothomealone.resources.location_check_in_chat_off
import com.nothomealone.resources.location_check_in_failed
import com.nothomealone.resources.location_check_in_no_one_to_tell
import com.nothomealone.resources.location_check_in_no_position
import com.nothomealone.resources.location_check_in_pick_recipients
import com.nothomealone.resources.location_check_in_post_to_chat
import com.nothomealone.resources.location_check_in_post_to_chat_hint
import com.nothomealone.resources.location_check_in_recipient_not_allowed
import com.nothomealone.resources.location_check_in_send
import com.nothomealone.resources.location_check_in_sent_with_position
import com.nothomealone.resources.location_check_in_texts_arrived
import com.nothomealone.resources.location_check_in_texts_home
import com.nothomealone.resources.location_check_in_texts_left
import com.nothomealone.resources.location_check_in_texts_ok
import com.nothomealone.resources.location_check_in_texts_on_my_way
import com.nothomealone.resources.location_check_in_title
import com.nothomealone.resources.location_check_in_to
import com.nothomealone.resources.location_check_in_waiting_for_position
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.Chip
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.Switch
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** What the check-in sheet's controls do: the map tab wires them; tests pass only those they follow. */
internal class CheckInActions(
    val onText: (CheckInText) -> Unit = {},
    val onRecipient: (memberId: String, picked: Boolean) -> Unit = { _, _ -> },
    val onPostToChat: (Boolean) -> Unit = {},
    val onSend: () -> Unit = {},
)

/**
 * Design 5.1: Check in, in a sheet over the map. Whether the phone's position is known yet; why the last send was
 * refused; the five texts; "To", the members picked among those who can see the map; "Also post to the family chat",
 * only while the member may post there; and Send with the text picked, at the foot. [onDismiss] is called once it closed.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun CheckInSheet(
    state: BottomSheetState,
    uiState: CheckInUiState,
    actions: CheckInActions,
    onDismiss: () -> Unit = {},
) {
    val text = stringResource(textLabel(uiState.text))
    BottomSheet(
        state = state,
        onDismiss = onDismiss,
        title = stringResource(Res.string.location_check_in_title),
        footer = {
            Button(
                text = stringResource(Res.string.location_check_in_send, text),
                onClick = actions.onSend,
                leadingIcon = Res.drawable.ic_send,
                enabled = uiState.canSend,
                loading = uiState.sending,
                modifier = Modifier.fillMaxWidth().testTag("check-in-send"),
            )
        },
    ) {
        PositionLine(uiState.position)
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            uiState.refusal?.let { refusal ->
                Alert(
                    text = stringResource(refusalText(refusal)),
                    variant = AlertVariant.Danger,
                    modifier = Modifier.testTag("check-in-refusal"),
                )
            }
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
            ) {
                CheckInText.entries.forEach { option ->
                    Chip(
                        text = stringResource(textLabel(option)),
                        selected = option == uiState.text,
                        onSelectedChange = { actions.onText(option) },
                        modifier = Modifier.testTag("check-in-text-$option"),
                    )
                }
            }
            RecipientsField(uiState, actions.onRecipient)
            if (uiState.mayPostToChat) PostToChatField(uiState.postToChat, actions.onPostToChat)
        }
    }
}

/** "Sent with your position", while the phone finds it "Finding your position…", or that it isn't known. */
@Composable
private fun PositionLine(position: CheckInPosition) {
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(
                    horizontal = NhaSpacing.space5,
                    vertical = NhaSpacing.space2,
                ).testTag("check-in-position"),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (position == CheckInPosition.Finding) {
            Spinner(contentDescription = null)
        } else {
            Icon(
                icon = Res.drawable.ic_map_pin,
                contentDescription = null,
                size = NhaSpacing.space4,
                tint = NhaTheme.colors.mutedForeground,
            )
        }
        Text(
            text =
                stringResource(
                    when (position) {
                        CheckInPosition.Finding -> Res.string.location_check_in_waiting_for_position
                        is CheckInPosition.Found -> Res.string.location_check_in_sent_with_position
                        CheckInPosition.NotFound -> Res.string.location_check_in_no_position
                    },
                ),
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.mutedForeground,
        )
    }
}

/** "To": the members who can see the map as chips, the member's own recipients picked at first. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RecipientsField(
    uiState: CheckInUiState,
    onRecipient: (memberId: String, picked: Boolean) -> Unit,
) {
    val candidates: List<Member> = (uiState.recipients as? LoadState.Content)?.data.orEmpty()
    val nobody = uiState.recipients is LoadState.Content && candidates.isEmpty()
    Field(
        label = stringResource(Res.string.location_check_in_to),
        hint = if (nobody) stringResource(Res.string.location_check_in_no_one_to_tell) else null,
        error = if (uiState.needsRecipients && !nobody) stringResource(Res.string.location_check_in_pick_recipients) else null,
    ) {
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        ) {
            candidates.forEach { member ->
                MemberChip(
                    member = member,
                    selected = member.id in uiState.picked,
                    enabled = !uiState.sending,
                    onSelectedChange = { picked -> onRecipient(member.id, picked) },
                )
            }
        }
    }
}

/** "Also post to the family chat", and that everyone in General reads it. */
@Composable
private fun PostToChatField(
    post: Boolean,
    onPostToChat: (Boolean) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
        Switch(
            checked = post,
            onCheckedChange = onPostToChat,
            label = stringResource(Res.string.location_check_in_post_to_chat),
            modifier = Modifier.testTag("check-in-post-to-chat"),
        )
        Text(
            text = stringResource(Res.string.location_check_in_post_to_chat_hint),
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.mutedForeground,
        )
    }
}

/** The text as the member reads it, such as "I've arrived". */
internal fun textLabel(text: CheckInText): StringResource =
    when (text) {
        CheckInText.Arrived -> Res.string.location_check_in_texts_arrived
        CheckInText.OnMyWay -> Res.string.location_check_in_texts_on_my_way
        CheckInText.Home -> Res.string.location_check_in_texts_home
        CheckInText.Left -> Res.string.location_check_in_texts_left
        CheckInText.Ok -> Res.string.location_check_in_texts_ok
    }

private fun refusalText(refusal: CheckInRefusal): StringResource =
    when (refusal) {
        CheckInRefusal.ChatOff -> Res.string.location_check_in_chat_off
        CheckInRefusal.ChatNotAllowed -> Res.string.location_check_in_chat_not_allowed
        CheckInRefusal.RecipientNotAllowed -> Res.string.location_check_in_recipient_not_allowed
        CheckInRefusal.Failed -> Res.string.location_check_in_failed
    }
