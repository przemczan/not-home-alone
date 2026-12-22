package com.nothomealone.chat.ui.today

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import com.nothomealone.chat.ConversationRoute
import com.nothomealone.chat.data.otherMembers
import com.nothomealone.chat.ui.ConversationsViewModel
import com.nothomealone.chat.ui.NewChatPeople
import com.nothomealone.chat.ui.NewConversationActions
import com.nothomealone.chat.ui.NewRoomFields
import com.nothomealone.chat.ui.rememberRoomForm
import com.nothomealone.chat.ui.showNotice
import com.nothomealone.members.Member
import com.nothomealone.modules.TodayAdding
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_dialog_cancel
import com.nothomealone.resources.chat_new_room_title
import com.nothomealone.resources.chat_screens_make_room
import com.nothomealone.resources.chat_screens_make_the_room
import com.nothomealone.resources.chat_screens_new_chat
import com.nothomealone.resources.chat_today_message
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.mobile_components_dock_discard
import com.nothomealone.resources.mobile_components_dock_discard_text
import com.nothomealone.resources.mobile_components_dock_discard_title
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.DesignSurface
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LocalDesignSurface
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** A message from Today's dock: the Chat tab's New chat, for a member with edit on Chat, as there. */
object MessageTodayAdding : TodayAdding {
    override val order: Int = 5

    override val label: StringResource = Res.string.chat_today_message

    override val icon: DrawableResource = Res.drawable.ic_message_circle

    @Composable
    override fun form(
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
        onClosed: () -> Unit,
    ): DockPanel? {
        NewConversationForm(navigator, snackbar, onClosed, koinViewModel())
        return null
    }
}

/**
 * New chat, open from the start: the chat made or picked opens over Today. It is [onClosed] then, or once its sheet
 * closed with none being made; one that couldn't be made says so on [snackbar].
 */
@Composable
internal fun NewConversationForm(
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
    onClosed: () -> Unit,
    viewModel: ConversationsViewModel,
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val others = remember(uiState.members, uiState.viewerId) { otherMembers(uiState.members, uiState.viewerId) }
    val scope = rememberCoroutineScope()
    val sheet = rememberBottomSheetState(fullHeight = true)
    // The sheet closes as soon as something is picked, before the server answered with the chat to open.
    var making by remember { mutableStateOf(false) }
    // The screen's, as Today takes this form away while the snackbar still shows.
    val screenScope = LocalLifecycleOwner.current.lifecycleScope
    LaunchedEffect(viewModel) {
        viewModel.opened.collect { conversationId ->
            onClosed()
            navigator.push(ConversationRoute(conversationId))
        }
    }
    LaunchedEffect(viewModel, snackbar) {
        viewModel.notices.collect { notice ->
            making = false
            screenScope.launch { snackbar.showNotice(notice) }
            if (!sheet.isVisible) onClosed()
        }
    }
    LaunchedEffect(sheet) { sheet.show() }

    fun startThenHide(start: () -> Unit) {
        making = true
        start()
        scope.launch { sheet.hide() }
    }
    NewChatSheet(
        state = sheet,
        others = others,
        actions =
            NewConversationActions(
                onCreateRoom = { startThenHide { viewModel.onCreateRoom(it) } },
                onCreatePrivateRoom = { name, memberIds -> startThenHide { viewModel.onCreatePrivateRoom(name, memberIds) } },
                onOpenDirectMessage = { startThenHide { viewModel.onOpenDirectMessage(it) } },
            ),
        onClosed = { if (!making) onClosed() },
    )
}

/** The people to write to, then the new room's form in their place. With the form filled in, closing asks first. */
@Composable
private fun NewChatSheet(
    state: BottomSheetState,
    others: List<Member>,
    actions: NewConversationActions,
    onClosed: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val form = rememberRoomForm()
    var makingRoom by remember { mutableStateOf(false) }
    var discarding by remember { mutableStateOf(false) }

    fun create() {
        if (form.complete) form.create(actions)
    }
    BottomSheet(
        state = state,
        onDismiss = onClosed,
        title = stringResource(if (makingRoom) Res.string.chat_new_room_title else Res.string.chat_screens_new_chat),
        dismissable = !form.changed,
        onDismissBlocked = { discarding = true },
        footer = {
            Button(
                text = stringResource(if (makingRoom) Res.string.chat_screens_make_the_room else Res.string.chat_screens_make_room),
                onClick = { if (makingRoom) create() else makingRoom = true },
                enabled = !makingRoom || form.complete,
                modifier = Modifier.fillMaxWidth(),
            )
        },
    ) {
        // As in the dock's panel they come from, on the sheet's own edge.
        CompositionLocalProvider(LocalDesignSurface provides DesignSurface.Dock) {
            Column(modifier = Modifier.padding(horizontal = NhaSpacing.space2)) {
                if (makingRoom) {
                    NewRoomFields(form, others, onDone = ::create)
                } else {
                    NewChatPeople(others, onPick = { actions.onOpenDirectMessage(it.id) })
                }
            }
        }
    }
    Dialog(
        visible = discarding,
        title = stringResource(Res.string.mobile_components_dock_discard_title),
        text = stringResource(Res.string.mobile_components_dock_discard_text),
        confirm =
            DialogAction(stringResource(Res.string.mobile_components_dock_discard)) {
                discarding = false
                scope.launch { state.hide() }
            },
        dismiss = DialogAction(stringResource(Res.string.chat_dialog_cancel)) { discarding = false },
        destructive = true,
    )
}
