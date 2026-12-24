package com.nothomealone.chat

import androidx.navigation.NavGraphBuilder
import com.nothomealone.admin.FamilyRow
import com.nothomealone.admin.familyRows
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.chat.data.ApiChatRepository
import com.nothomealone.chat.data.AttachRequests
import com.nothomealone.chat.data.CHAT_TYPING_EVENT
import com.nothomealone.chat.data.ChatDrafts
import com.nothomealone.chat.data.ChatQueries
import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.LastUsedChat
import com.nothomealone.chat.data.MessageJumps
import com.nothomealone.chat.data.TypingStore
import com.nothomealone.chat.data.TypingThrottle
import com.nothomealone.chat.share.ShareInbox
import com.nothomealone.chat.ui.ConversationViewModel
import com.nothomealone.chat.ui.ConversationsViewModel
import com.nothomealone.chat.ui.files.ConversationFilesViewModel
import com.nothomealone.chat.ui.members.ConversationMembersViewModel
import com.nothomealone.chat.ui.pins.ConversationPinsViewModel
import com.nothomealone.chat.ui.search.ConversationSearchViewModel
import com.nothomealone.chat.ui.search.MessageSearchViewModel
import com.nothomealone.chat.ui.sendtochat.SendToChatAction
import com.nothomealone.chat.ui.share.SendToViewModel
import com.nothomealone.chat.ui.share.chatAccessOf
import com.nothomealone.chat.ui.today.MessageTodayAdding
import com.nothomealone.chat.upload.FileMessages
import com.nothomealone.chat.upload.TusUploadQueue
import com.nothomealone.chat.upload.UploadQueue
import com.nothomealone.data.local.AppDatabase
import com.nothomealone.di.AppScope
import com.nothomealone.links.AppLink
import com.nothomealone.live.LiveEventStream
import com.nothomealone.live.LiveProtocol
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ItemActionSlot
import com.nothomealone.modules.MemberMessageSlot
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.TabPlace
import com.nothomealone.modules.TodayAdding
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_name
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActionRouter
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import org.koin.core.module.Module
import org.koin.core.module.dsl.viewModel
import org.koin.dsl.bind
import org.koin.dsl.binds
import org.koin.dsl.module

/** Chat's live event types (packages/contracts/src/chat/events.ts). */
object ChatEvents {
    const val CONVERSATION_SHOWN = "chat.conversation-shown"
    const val CONVERSATION_CHANGED = "chat.conversation-changed"
    const val CONVERSATION_HIDDEN = "chat.conversation-hidden"
    const val MESSAGE_POSTED = "chat.message-posted"
    const val MESSAGE_EDITED = "chat.message-edited"
    const val MESSAGE_DELETED = "chat.message-deleted"
    const val REACTIONS_CHANGED = "chat.reactions-changed"
    const val PINS_CHANGED = "chat.pins-changed"
    const val POLL_CHANGED = "chat.poll-changed"
    const val TYPING = CHAT_TYPING_EVENT
    const val READ_POSITION_CHANGED = "chat.read-position-changed"
}

/**
 * Chat in the shell: its tab with the member's unread count, its screens, "Send to chat" on other
 * modules' items, and what each live event loads again, as the web's chat-surface.tsx maps them. The app's
 * invalidations are by event type, not by conversation, so an event loads again every conversation's key of
 * its kind that a screen shows; one nobody shows loads when it is next shown.
 */
class ChatModuleEntry(
    repository: ChatRepository,
    sendToChat: SendToChatAction,
) : ModuleEntry {
    override val key: String = ModuleKeys.CHAT

    override val tab: ModuleTab = ModuleTab(Res.string.chat_name, Res.drawable.ic_message_circle, TabPlace.Bar, order = 3)

    override val rootRoute: Any = ConversationsRoute

    override fun NavGraphBuilder.graph(navigator: ShellNavigator) = chatGraph(navigator)

    override val unreadCount: Flow<Int> = repository.unreadCount

    override val itemAction: ItemActionSlot = sendToChat

    override val todayAdding: TodayAdding = MessageTodayAdding

    override val memberMessage: MemberMessageSlot =
        object : MemberMessageSlot {
            override val needs: ModulePermission = ModulePermission.Edit

            override suspend fun routeTo(memberId: String): Any = ConversationRoute(repository.openDirectMessage(memberId).id)
        }

    override val invalidations: Map<String, Set<String>> =
        listOf(ChatEvents.CONVERSATION_SHOWN, ChatEvents.CONVERSATION_CHANGED, ChatEvents.CONVERSATION_HIDDEN).associateWith {
            setOf(ChatQueries.CONVERSATIONS, ChatQueries.CONVERSATION, ChatQueries.UNREAD_COUNT, ChatQueries.READ_POSITIONS)
        } +
            listOf(ChatEvents.MESSAGE_POSTED, ChatEvents.MESSAGE_DELETED).associateWith { messageChanges } +
            mapOf(
                // A pinned message shows whole among the pins. Deleting one sends PINS_CHANGED too.
                ChatEvents.MESSAGE_EDITED to messageChanges + ChatQueries.PINS,
                ChatEvents.REACTIONS_CHANGED to setOf(ChatQueries.MESSAGES),
                ChatEvents.PINS_CHANGED to setOf(ChatQueries.MESSAGES, ChatQueries.PINS, ChatQueries.CONVERSATION),
                ChatEvents.POLL_CHANGED to setOf(ChatQueries.MESSAGES, ChatQueries.PINS),
                ChatEvents.READ_POSITION_CHANGED to
                    setOf(ChatQueries.READ_POSITIONS, ChatQueries.CONVERSATION, ChatQueries.CONVERSATIONS, ChatQueries.UNREAD_COUNT),
                // Typing changes no query: it goes to the TypingStore through the LiveEventStream.
                ChatEvents.TYPING to emptySet(),
                LiveProtocol.MODULE_SWITCHED to setOf(ChatQueries.ROOT),
                LiveProtocol.PERMISSIONS_CHANGED to setOf(ChatQueries.ROOT),
                // A new message notifies its readers (docs/chat/decisions/0012), so the Chat tab's count
                // stays live while no chat screen is on a back stack and its events aren't subscribed.
                LiveProtocol.NOTIFICATIONS_CHANGED to setOf(ChatQueries.UNREAD_COUNT, ChatQueries.CONVERSATIONS),
            )

    override val liveEvents: Set<String> = invalidations.keys - LiveProtocol.platformEvents.toSet()

    override fun routeForLink(link: AppLink): Any? = link.segmentsAfter(webPath).singleOrNull()?.let(::ConversationRoute)
}

private val messageChanges =
    setOf(ChatQueries.CONVERSATIONS, ChatQueries.MESSAGES, ChatQueries.UNREAD_COUNT, ChatQueries.READ_POSITIONS)

val chatModule: Module =
    module {
        single { LastUsedChat() } bind SignOutCleaner::class
        single { SendToChatAction(get(), get<EnabledModules>().accessOf(ModuleKeys.CHAT), get<ItemActionRouter>().online, get()) }
        single { ChatModuleEntry(get(), get()) } bind ModuleEntry::class
        single { ChatDrafts() } bind SignOutCleaner::class
        single { MessageJumps() } bind SignOutCleaner::class
        single { AttachRequests() } bind SignOutCleaner::class
        single {
            val scope = get<AppScope>()
            TypingStore(scope).also { store ->
                val events = get<LiveEventStream>().events
                scope.launch { events.collect(store::onLiveEvent) }
            }
        } bind SignOutCleaner::class
        single { TypingThrottle(get()) }
        single { get<AppDatabase>().uploadResumeDao() }
        // The app's root runs it (App.kt); signing out cancels the uploads and deletes their rows and copies.
        single {
            TusUploadQueue(
                tusClient = get(),
                fileStore = get(),
                dao = get(),
                networkMonitor = get(),
                session = get<AuthRepository>().session,
                scope = get<AppScope>(),
                clock = get(),
            )
        } binds arrayOf(UploadQueue::class, SignOutCleaner::class)
        single { FileMessages(get(), get(), get<AppScope>()) } binds arrayOf(FileMessages::class, SignOutCleaner::class)
        single<ChatRepository> {
            ApiChatRepository(
                queryCache = get(),
                signedInApi = get(),
                session = get<AuthRepository>().session,
                typingThrottle = get(),
                membersRepository = get(),
            )
        }
        viewModel {
            val mayStart = get<EnabledModules>().permissionOf(ModuleKeys.CHAT).map { it == ModulePermission.Edit }
            ConversationsViewModel(get(), get(), get(), get(), mayStart)
        }
        viewModel { MessageSearchViewModel(get(), get(), get(), get()) }
        // One conversation, by the route's id.
        viewModel { params ->
            ConversationViewModel(params.get(), get(), get(), get(), get(), get(), get(), get(), get(), get(), get(), get(), get())
        }
        viewModel { params -> ConversationSearchViewModel(params.get(), get(), get(), get(), get()) }
        viewModel { params -> ConversationFilesViewModel(params.get(), get(), get(), get(), get(), get(), get()) }
        viewModel { params -> ConversationPinsViewModel(params.get(), get(), get(), get(), get(), get()) }
        viewModel { params ->
            val mayOpenPages =
                get<AuthRepository>().session.map { session ->
                    (session as? SessionState.SignedIn)?.member?.let { FamilyRow.Members in familyRows(it) } == true
                }
            ConversationMembersViewModel(params.get(), get(), get(), get(), mayOpenPages)
        }
        // The activity delivers what another app shares; it waits here through a sign-in until Send to takes it.
        single { ShareInbox() }
        viewModel {
            val modules = get<EnabledModules>()
            val access = combine(modules.keys, modules.permissionOf(ModuleKeys.CHAT), ::chatAccessOf)
            SendToViewModel(get(), get(), get(), get(), get(), access)
        }
    }
