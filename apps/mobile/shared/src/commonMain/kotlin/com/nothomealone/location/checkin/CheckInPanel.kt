package com.nothomealone.location.checkin

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.CheckInText
import com.nothomealone.location.sharing.MemberChip
import com.nothomealone.location.turnon.TurnOnFor
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_house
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
import com.nothomealone.resources.location_check_in_sent
import com.nothomealone.resources.location_check_in_sent_with_position
import com.nothomealone.resources.location_check_in_texts_arrived
import com.nothomealone.resources.location_check_in_texts_home
import com.nothomealone.resources.location_check_in_texts_left
import com.nothomealone.resources.location_check_in_texts_ok
import com.nothomealone.resources.location_check_in_texts_on_my_way
import com.nothomealone.resources.location_check_in_title
import com.nothomealone.resources.location_check_in_to
import com.nothomealone.resources.location_check_in_waiting_for_position
import com.nothomealone.resources.location_phone_check_in_shared_device
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource

/** What the check-in's controls do: the map and Today wire them; tests pass only those they follow. */
internal class CheckInActions(
    val onText: (CheckInText) -> Unit = {},
    val onRecipient: (memberId: String, picked: Boolean) -> Unit = { _, _ -> },
    val onPostToChat: (Boolean) -> Unit = {},
    val onSend: () -> Unit = {},
) {
    constructor(viewModel: CheckInViewModel) : this(
        onText = viewModel::onText,
        onRecipient = viewModel::onRecipient,
        onPostToChat = viewModel::onPostToChat,
        onSend = viewModel::onSend,
    )
}

/**
 * Check in, in the map's dock: [CheckInFields] under whether the phone's position is known yet, and the wide button
 * naming the text it sends. Whoever opens it calls [CheckInViewModel.onOpen].
 */
@Composable
internal fun checkInPanel(
    uiState: CheckInUiState,
    actions: CheckInActions,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.location_check_in_title)
    return DockPanel(
        key = "check-in",
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = sendText(uiState),
                icon = Res.drawable.ic_send,
                enabled = uiState.canSend || uiState.sending,
                busy = uiState.sending,
                onClick = actions.onSend,
            )
        },
    ) {
        PanelTitle(title, supporting = positionText(uiState))
        CheckInFields(uiState, actions)
    }
}

/** Send "I've arrived". */
@Composable
private fun sendText(uiState: CheckInUiState): String =
    stringResource(Res.string.location_check_in_send, stringResource(textLabel(uiState.text)))

/**
 * "Sent with where you are now", while the phone finds it "Finding your position", or that it isn't known. While location
 * is off the position is found after Send, or on a shared device not at all, which it says.
 */
@Composable
private fun positionText(uiState: CheckInUiState): String =
    stringResource(
        when {
            uiState.locationOff && !uiState.mayTurnOn -> Res.string.location_phone_check_in_shared_device
            uiState.locationOff && !uiState.sending -> Res.string.location_check_in_sent_with_position
            uiState.position == CheckInPosition.Finding -> Res.string.location_check_in_waiting_for_position
            uiState.position == CheckInPosition.NotFound -> Res.string.location_check_in_no_position
            else -> Res.string.location_check_in_sent_with_position
        },
    )

/**
 * Why the last send was refused; the five texts; "To", the members picked among those who can see the map; and "Also
 * post in General", only while the member may post there.
 */
@Composable
private fun CheckInFields(
    uiState: CheckInUiState,
    actions: CheckInActions,
) {
    uiState.refusal?.let { PanelError(stringResource(refusalText(it))) }
    ChipGroup {
        CheckInText.entries.forEach { option ->
            ChoiceChip(
                text = stringResource(textLabel(option)),
                selected = option == uiState.text,
                onSelectedChange = { actions.onText(option) },
                onlyOne = true,
                enabled = !uiState.sending,
            )
        }
    }
    Recipients(uiState, actions.onRecipient)
    if (uiState.mayPostToChat) {
        OptionSwitchRow(
            text = stringResource(Res.string.location_check_in_post_to_chat),
            icon = Res.drawable.ic_house,
            supporting = stringResource(Res.string.location_check_in_post_to_chat_hint),
            checked = uiState.postToChat,
            onCheckedChange = actions.onPostToChat,
            enabled = !uiState.sending,
            modifier = Modifier.testTag("check-in-post-to-chat"),
        )
    }
}

/** "To": the members who can see the map as chips, the member's own recipients picked at first. */
@Composable
private fun Recipients(
    uiState: CheckInUiState,
    onRecipient: (memberId: String, picked: Boolean) -> Unit,
) {
    val candidates = (uiState.recipients as? LoadState.Content)?.data
    PanelLabel(stringResource(Res.string.location_check_in_to))
    ChipGroup {
        candidates.orEmpty().forEach { member ->
            MemberChip(
                member = member,
                selected = member.id in uiState.picked,
                enabled = !uiState.sending,
                onSelectedChange = { picked -> onRecipient(member.id, picked) },
            )
        }
    }
    when {
        candidates?.isEmpty() == true -> PanelHint(stringResource(Res.string.location_check_in_no_one_to_tell))
        uiState.needsRecipients -> PanelError(stringResource(Res.string.location_check_in_pick_recipients))
    }
}

/**
 * Once the check-in went, calls [onSent] and [snackbar] says so, also when the panel is closed by then. With location off
 * it is asked to turn on ([onAskToTurnOn]); once the screen is in view again and nothing is [askingToTurnOn] over it, the
 * check-in that waited goes or is forgotten, and [onBack] shows it again.
 */
@Composable
internal fun CheckInNotices(
    viewModel: CheckInViewModel,
    snackbar: SnackbarHostState,
    onSent: () -> Unit,
    onAskToTurnOn: (TurnOnFor) -> Unit,
    askingToTurnOn: Boolean,
    onBack: () -> Unit = {},
) {
    val sent by rememberUpdatedState(onSent)
    val askToTurnOn by rememberUpdatedState(onAskToTurnOn)
    val back by rememberUpdatedState(onBack)
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    // The screen's, as Today takes the check-in away once it closed, while the snackbar still shows.
    val screenScope = LocalLifecycleOwner.current.lifecycleScope
    LaunchedEffect(viewModel, snackbar) {
        viewModel.notices.collect { notice ->
            when (notice) {
                is CheckInNotice.AskToTurnOn -> {
                    askToTurnOn(notice.turnOnFor)
                }

                CheckInNotice.Sent -> {
                    sent()
                    screenScope.launch { snackbar.show(getString(Res.string.location_check_in_sent)) }
                }
            }
        }
    }
    LaunchedEffect(viewModel, lifecycle, askingToTurnOn) {
        if (askingToTurnOn) return@LaunchedEffect
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) { if (viewModel.onBackInView()) back() }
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
