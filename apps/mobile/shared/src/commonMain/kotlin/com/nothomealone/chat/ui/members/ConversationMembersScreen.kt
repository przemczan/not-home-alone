package com.nothomealone.chat.ui.members

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.admin.MemberRoute
import com.nothomealone.chat.ConversationRoute
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationKind
import com.nothomealone.chat.data.membersInRoom
import com.nothomealone.chat.data.otherMembers
import com.nothomealone.chat.ui.ChatAbout
import com.nothomealone.chat.ui.ChatNotices
import com.nothomealone.chat.ui.ConversationActions
import com.nothomealone.chat.ui.ConversationLinks
import com.nothomealone.chat.ui.ConversationPanel
import com.nothomealone.chat.ui.GoneChatScreen
import com.nothomealone.chat.ui.MemberLead
import com.nothomealone.chat.ui.conversationLinksTo
import com.nothomealone.chat.ui.conversationPanel
import com.nothomealone.chat.ui.leaveChat
import com.nothomealone.chat.ui.mayWrite
import com.nothomealone.chat.ui.name
import com.nothomealone.chat.ui.status
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_actions_members
import com.nothomealone.resources.chat_members_add_title
import com.nothomealone.resources.chat_members_count
import com.nothomealone.resources.chat_screens_add_to_chat
import com.nothomealone.resources.chat_screens_everyone_in
import com.nothomealone.resources.chat_screens_find_member
import com.nothomealone.resources.chat_screens_find_or_add_member
import com.nothomealone.resources.chat_screens_made_this_room
import com.nothomealone.resources.chat_screens_member_you
import com.nothomealone.resources.chat_screens_members_load_failed_title
import com.nothomealone.resources.chat_screens_nothing_with
import com.nothomealone.resources.ic_users
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.loadErrorReason
import com.nothomealone.text.foldForSearch
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FOUND_SHOWN
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.NoMatchText
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * Who is in one chat, pushed from its options: [ConversationMembersContent] wired to its view model. A person opens on
 * their own page for a viewer who may see it, else as their direct message; leaving the chat goes back past it.
 */
@Composable
internal fun ConversationMembersScreen(
    conversationId: String,
    navigator: ShellNavigator,
    viewModel: ConversationMembersViewModel = koinViewModel(key = conversationId) { parametersOf(conversationId) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    ChatNotices(notices = viewModel.notices, snackbar = snackbar)
    LaunchedEffect(viewModel) { viewModel.directMessages.opened.collect { navigator.push(ConversationRoute(it)) } }
    LaunchedEffect(viewModel) { viewModel.gone.collect { navigator.leaveChat(conversationId) } }
    ConversationMembersContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            ConversationMembersActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onOpenMember = { member ->
                    if (uiState.mayOpenPages) navigator.push(MemberRoute(member.id)) else viewModel.directMessages.onOpen(member)
                },
                conversation = viewModel.changes.actions(),
                links = conversationLinksTo(navigator, members = false),
            ),
    )
}

/** What the members' controls do: [ConversationMembersScreen] wires them; tests pass only those they follow. */
internal class ConversationMembersActions(
    val onBack: () -> Unit = {},
    /** "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onOpenMember: (Member) -> Unit = {},
    /** What the chat's options change. */
    val conversation: ConversationActions = ConversationActions(),
    /** The screens the chat's options lead to. */
    val links: ConversationLinks = ConversationLinks(),
)

/** The members' open panel of the chat; [picked] is who is picked as adding members opens. */
private class OpenMembersPanel(
    val panel: ConversationPanel,
    val picked: List<String> = emptyList(),
)

/**
 * Who is in the chat, the viewer first. The dock's field finds one of them or someone to add; the dots and the plus are
 * there only where the viewer may add members.
 */
@Composable
internal fun ConversationMembersContent(
    uiState: ConversationMembersUiState,
    actions: ConversationMembersActions,
    snackbar: SnackbarHostState,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    val chat = uiState.chat
    val title = stringResource(Res.string.chat_actions_members)
    if (chat.gone) return GoneChatScreen(title, actions.onBack)
    val find = rememberFindText()
    var panel by remember { mutableStateOf<OpenMembersPanel?>(null) }
    val conversation = chat.loaded
    val inRoom =
        remember(conversation, chat.people, chat.viewerId) {
            conversation?.let { membersInRoom(it, chat.members, chat.viewerId) }.orEmpty()
        }
    // Without the page there is the direct message, which needs edit on chat.
    val mayOpen = uiState.mayOpenPages || conversation?.mayWrite == true
    val content = if (chat.conversation is LoadState.Content) chat.people else chat.conversation
    val row: @Composable (Member) -> Unit = { member ->
        // Found while typing they are in a panel, which goes first; in the list they open at once.
        val dock = LocalDockState.current
        MemberRow(
            member = member,
            chat = chat,
            onOpen =
                {
                    find.clear()
                    dock.closeThen { actions.onOpenMember(member) }
                }.takeIf { mayOpen },
        )
    }
    ScreenLayout(
        title = title,
        status = chat.status(content, membersStatus(chat, inRoom.size), timeZone),
        onBack = actions.onBack,
        dock = { dock ->
            Dock(
                state = dock,
                snackbar = snackbar,
                panel =
                    conversation?.let {
                        openPanel(panel, it, chat, actions) { next -> panel = next }
                            ?: foundPanel(find, it, chat, inRoom, row, onAdd = { member ->
                                find.clear()
                                dock.closeThen { panel = OpenMembersPanel(ConversationPanel.AddMembers, listOf(member.id)) }
                            })
                    },
            ) {
                if (content is LoadState.Error) {
                    TryAgainRow(onRefresh = actions.onRefresh)
                } else {
                    MembersDockRow(find, chat, onPanel = { panel = OpenMembersPanel(it) })
                }
            }
        },
    ) { padding ->
        when (content) {
            LoadState.Loading -> {
                ScreenLoading(padding)
            }

            is LoadState.Error -> {
                ScreenMessage(
                    icon = Res.drawable.ic_users,
                    title = stringResource(Res.string.chat_screens_members_load_failed_title),
                    text = stringResource(loadErrorReason(content.cause)),
                    padding = padding,
                )
            }

            is LoadState.Content -> {
                LazyColumn(modifier = Modifier.fillMaxSize(), contentPadding = padding) {
                    items(inRoom, key = { it.id }) { row(it) }
                }
            }
        }
    }
}

/** "Parents · 4 members", or that everyone in the family is in the room; the name alone until they are loaded. */
@Composable
private fun membersStatus(
    chat: ChatAbout,
    count: Int,
): ScreenStatus {
    val everyone = chat.loaded?.kind.let { it == ConversationKind.General || it == ConversationKind.FamilyRoom }
    return when {
        everyone -> ScreenStatus(stringResource(Res.string.chat_screens_everyone_in, chat.name()))
        count == 0 -> chat.status(detail = null)
        else -> chat.status(pluralStringResource(Res.plurals.chat_members_count, count, count))
    }
}

/** A person of the chat; the viewer's own row says so and opens nothing, nor does any without [onOpen]. */
@Composable
private fun MemberRow(
    member: Member,
    chat: ChatAbout,
    onOpen: (() -> Unit)?,
) {
    val own = member.id == chat.viewerId
    ScreenRow(
        title = if (own) stringResource(Res.string.chat_screens_member_you, member.displayName) else member.displayName,
        supporting = if (chat.loaded?.createdBy == member.id) stringResource(Res.string.chat_screens_made_this_room) else null,
        lead = { MemberLead(member) },
        onClick = onOpen.takeUnless { own },
    )
}

@Composable
private fun MembersDockRow(
    find: FindText,
    chat: ChatAbout,
    onPanel: (ConversationPanel) -> Unit,
) {
    val mayAdd = chat.loaded?.can?.addMembers == true
    val adds = mayAdd && !chat.offline
    DockFieldRow(
        state = find.input,
        onFocus = find::reopen,
        placeholder = stringResource(if (adds) Res.string.chat_screens_find_or_add_member else Res.string.chat_screens_find_member),
        onOptions = { onPanel(ConversationPanel.Options) }.takeIf { mayAdd },
        fullForm =
            if (adds) {
                DockAction(stringResource(Res.string.chat_members_add_title)) { onPanel(ConversationPanel.AddMembers) }
            } else {
                null
            },
    )
}

@Composable
private fun openPanel(
    open: OpenMembersPanel?,
    conversation: Conversation,
    chat: ChatAbout,
    actions: ConversationMembersActions,
    onOpen: (OpenMembersPanel?) -> Unit,
): DockPanel? =
    open?.let {
        conversationPanel(
            panel = it.panel,
            conversation = conversation,
            name = chat.name(),
            others = otherMembers(chat.members, chat.viewerId),
            needsConnection = chat.offline,
            actions = actions.conversation,
            links = actions.links,
            onPanel = { next -> onOpen(next?.let(::OpenMembersPanel)) },
            pickedToAdd = it.picked,
        )
    }

/** Over the field while the viewer types: who in the chat matches, then who could be added to it. */
@Composable
private fun foundPanel(
    find: FindText,
    conversation: Conversation,
    chat: ChatAbout,
    inRoom: List<Member>,
    row: @Composable (Member) -> Unit,
    onAdd: (Member) -> Unit,
): DockPanel? {
    if (!find.open) return null
    val text = find.text
    val found = inRoom.filter { it.isNamed(text) }.take(FOUND_SHOWN)
    val toAdd =
        if (conversation.can.addMembers && !chat.offline) {
            otherMembers(chat.members, chat.viewerId).filter { it.id !in conversation.memberIds && it.isNamed(text) }.take(FOUND_SHOWN)
        } else {
            emptyList()
        }
    return DockPanel(
        key = "members-found",
        title = stringResource(Res.string.chat_screens_find_member),
        onClose = find::close,
        keepsTyping = true,
    ) {
        found.forEach { row(it) }
        toAdd.forEach { member ->
            ScreenRow(
                title = member.displayName,
                supporting = stringResource(Res.string.chat_screens_add_to_chat),
                lead = { MemberLead(member) },
                onClick = { onAdd(member) },
            )
        }
        if (found.isEmpty() && toAdd.isEmpty()) NoMatchText(stringResource(Res.string.chat_screens_nothing_with, text))
    }
}

private fun Member.isNamed(text: String): Boolean = foldForSearch(text) in foldForSearch(displayName)
