package com.nothomealone.chat.ui.sendtochat

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.chat.ConversationRoute
import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.conversationRowsOf
import com.nothomealone.chat.ui.chatFailureText
import com.nothomealone.chat.ui.conversationTitle
import com.nothomealone.chat.ui.share.ConversationChoiceGroup
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.LocalLinkedModules
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ItemActionSheetHost
import com.nothomealone.modules.ItemActionSlot
import com.nothomealone.modules.ModuleAccess
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_send_to_chat_action
import com.nothomealone.resources.chat_send_to_chat_cant_post
import com.nothomealone.resources.chat_send_to_chat_closed
import com.nothomealone.resources.chat_send_to_chat_link_not_available
import com.nothomealone.resources.chat_send_to_chat_load_failed
import com.nothomealone.resources.chat_send_to_chat_message
import com.nothomealone.resources.chat_send_to_chat_needs_connection
import com.nothomealone.resources.chat_send_to_chat_no_conversations
import com.nothomealone.resources.chat_send_to_chat_open_chat
import com.nothomealone.resources.chat_send_to_chat_people
import com.nothomealone.resources.chat_send_to_chat_rooms
import com.nothomealone.resources.chat_send_to_chat_send
import com.nothomealone.resources.chat_send_to_chat_sent
import com.nothomealone.resources.chat_send_to_chat_switched_off
import com.nothomealone.resources.chat_send_to_chat_title
import com.nothomealone.resources.chat_unknown_member
import com.nothomealone.resources.common_links_untitled
import com.nothomealone.resources.ic_cloud_off
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_rotate_cw
import com.nothomealone.resources.ic_send
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.settings.SettingsSectionHeader
import com.nothomealone.states.loadErrorReason
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.ItemLink
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource

/**
 * Chat's item action (docs/mobile-app/decisions/0025): "Send to chat" on another module's item, which
 * needs edit on chat, opening [SendToChatSheet].
 */
class SendToChatAction(
    private val repository: ChatRepository,
    private val chatAccess: Flow<ModuleAccess?>,
    private val online: Flow<Boolean>,
) : ItemActionSlot {
    override val label: StringResource = Res.string.chat_send_to_chat_action

    override val icon = Res.drawable.ic_send

    override val needs: ModulePermission = ModulePermission.Edit

    @Composable
    override fun Sheet(host: ItemActionSheetHost) {
        val scope = rememberCoroutineScope()
        val model = remember(host.item.link) { SendToChatModel(repository, host.item.link, chatAccess, online, scope) }
        SendToChatSheet(model = model, host = host)
    }
}

/**
 * Send to chat (docs/chat/spec.md › Send to chat) as a bottom sheet, [SendToChatContent] wired to [model]: it
 * rises once composed. Sent, it closes and the item's screen says "Sent to …" with "Open chat", which opens
 * that conversation at the Chat tab; the member stays on the item.
 */
@Composable
internal fun SendToChatSheet(
    model: SendToChatModel,
    host: ItemActionSheetHost,
) {
    // A form: it opens expanded, so Send and the message are on screen at once.
    val state = rememberBottomSheetState(fullHeight = true)
    val uiState by model.uiState.collectAsStateWithLifecycle()
    val message = rememberTextFieldState(host.item.suggestedText.orEmpty())
    val names by rememberUpdatedState(conversationNames(uiState))
    LaunchedEffect(state) { state.show() }
    LaunchedEffect(model) {
        model.sent.collect { conversation ->
            // Read before hiding: once hidden, onDismiss ends this effect, so a later suspension would lose the snackbar.
            val sentMessage = getString(Res.string.chat_send_to_chat_sent, names[conversation.id].orEmpty())
            val openChat = getString(Res.string.chat_send_to_chat_open_chat)
            state.hide()
            host.showSnackbar(sentMessage, openChat) {
                host.navigator.openModule(ModuleKeys.CHAT)
                host.navigator.push(ConversationRoute(conversation.id))
            }
        }
    }
    BottomSheet(
        state = state,
        onDismiss = host.onClose,
        title = stringResource(Res.string.chat_send_to_chat_title),
        footer = {
            Button(
                text = stringResource(Res.string.chat_send_to_chat_send),
                onClick = { model.onSend(message.text.toString()) },
                enabled = uiState.canSend,
                loading = uiState.sending,
                leadingIcon = Res.drawable.ic_send,
                modifier = Modifier.fillMaxWidth(),
            )
        },
    ) {
        SendToChatContent(
            item = host.item,
            uiState = uiState,
            message = message,
            onPick = model::onPick,
            onRetry = model::refresh,
        )
    }
}

/** Each listed conversation's name as its row shows it, by id, for the snackbar, which outlives the sheet. */
@Composable
private fun conversationNames(uiState: SendToChatUiState): Map<String, String> {
    val listed = (uiState.conversations as? LoadState.Content)?.data.orEmpty()
    val unknownName = stringResource(Res.string.chat_unknown_member)
    val rows =
        remember(listed, uiState.members, uiState.viewerId, unknownName) {
            conversationRowsOf(listed, uiState.members, uiState.viewerId, unknownName)
        }
    return rows.associate { it.conversation.id to conversationTitle(it) }
}

/**
 * The sheet's content: the item as a link preview, then, while the member may post, the conversations,
 * rooms then people, and the optional message; otherwise why they can't. A refusal shows above Send.
 */
@Composable
internal fun SendToChatContent(
    item: ActionItem,
    uiState: SendToChatUiState,
    message: TextFieldState,
    onPick: (String) -> Unit,
    onRetry: suspend () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4)) {
        ItemPreview(item = item, modifier = Modifier.padding(horizontal = NhaSpacing.space5))
        val blocked = uiState.blocked
        if (blocked != null) {
            Alert(
                text = stringResource(blockText(blocked)),
                variant = AlertVariant.Warning,
                modifier = Modifier.padding(horizontal = NhaSpacing.space5),
            )
            return@Column
        }
        Conversations(uiState = uiState, onPick = onPick, onRetry = onRetry)
        Column(
            modifier = Modifier.padding(horizontal = NhaSpacing.space5),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        ) {
            Field(label = stringResource(Res.string.chat_send_to_chat_message)) { field ->
                Input(
                    state = message,
                    field = field,
                    singleLine = false,
                    inputTransformation = InputTransformation.maxLength(MESSAGE_TEXT_MAX_LENGTH),
                    modifier = Modifier.heightIn(max = MESSAGE_MAX_HEIGHT),
                )
            }
            if (!uiState.online) {
                Text(
                    text = stringResource(Res.string.chat_send_to_chat_needs_connection),
                    style = NhaTheme.typography.bodySm,
                    color = NhaTheme.colors.subtleForeground,
                )
            }
            uiState.refusal?.let { refusal ->
                Alert(text = stringResource(refusalText(refusal)), variant = AlertVariant.Danger)
            }
        }
    }
}

/** What is sent: the item as its link shows in chat, with nothing to tap, as the member is on it already. */
@Composable
private fun ItemPreview(
    item: ActionItem,
    modifier: Modifier = Modifier,
) {
    val module = LocalLinkedModules.current[item.link.module]
    ItemLink(
        title = item.title.ifBlank { stringResource(Res.string.common_links_untitled) },
        moduleName = module?.name?.let { stringResource(it) } ?: item.link.module,
        icon = module?.icon ?: Res.drawable.ic_link,
        onClick = null,
        modifier = modifier,
    )
}

/**
 * The conversations the member may post in, as radio rows under "Rooms" and "People". Not a
 * [com.nothomealone.states.ScreenState], which fills a screen: the sheet's content takes only the height it
 * needs.
 */
@Composable
private fun Conversations(
    uiState: SendToChatUiState,
    onPick: (String) -> Unit,
    onRetry: suspend () -> Unit,
) {
    when (val conversations = uiState.conversations) {
        LoadState.Loading -> {
            Spinner(modifier = Modifier.padding(horizontal = NhaSpacing.space5))
        }

        is LoadState.Error -> {
            val scope = rememberCoroutineScope()
            EmptyState(
                icon = Res.drawable.ic_cloud_off,
                title = stringResource(Res.string.chat_send_to_chat_load_failed),
                text = stringResource(loadErrorReason(conversations.cause)),
                modifier = Modifier.fillMaxWidth(),
                action = {
                    Button(
                        text = stringResource(Res.string.mobile_states_try_again),
                        onClick = { scope.launch { onRetry() } },
                        leadingIcon = Res.drawable.ic_rotate_cw,
                    )
                },
            )
        }

        is LoadState.Content -> {
            if (conversations.data.isEmpty()) {
                Alert(
                    text = stringResource(Res.string.chat_send_to_chat_no_conversations),
                    modifier = Modifier.padding(horizontal = NhaSpacing.space5),
                )
                return
            }
            val unknownName = stringResource(Res.string.chat_unknown_member)
            val chosen = uiState.chosen?.id
            Column(modifier = Modifier.fillMaxWidth()) {
                Group(Res.string.chat_send_to_chat_rooms, uiState.rooms, uiState, unknownName, chosen, onPick)
                Group(Res.string.chat_send_to_chat_people, uiState.people, uiState, unknownName, chosen, onPick)
            }
        }
    }
}

@Composable
private fun Group(
    title: StringResource,
    conversations: List<Conversation>,
    uiState: SendToChatUiState,
    unknownName: String,
    chosen: String?,
    onPick: (String) -> Unit,
) {
    if (conversations.isEmpty()) return
    val rows =
        remember(conversations, uiState.members, uiState.viewerId, unknownName) {
            conversationRowsOf(conversations, uiState.members, uiState.viewerId, unknownName)
        }
    SettingsSectionHeader(title = stringResource(title), top = NhaSpacing.space1)
    ConversationChoiceGroup(rows = rows, selected = chosen, onSelect = onPick)
}

private fun blockText(blocked: SendToChatBlock): StringResource =
    when (blocked) {
        SendToChatBlock.SwitchedOff -> Res.string.chat_send_to_chat_switched_off
        SendToChatBlock.CantPost -> Res.string.chat_send_to_chat_cant_post
    }

private fun refusalText(refusal: SendToChatRefusal): StringResource =
    when (refusal) {
        SendToChatRefusal.LinkNotAvailable -> Res.string.chat_send_to_chat_link_not_available
        SendToChatRefusal.Closed -> Res.string.chat_send_to_chat_closed
        SendToChatRefusal.SwitchedOff -> Res.string.chat_send_to_chat_switched_off
        SendToChatRefusal.CantPost -> Res.string.chat_send_to_chat_cant_post
        is SendToChatRefusal.Failed -> chatFailureText(refusal.cause)
    }

/** About four lines of the message; more scrolls inside the field. */
private val MESSAGE_MAX_HEIGHT = 120.dp
