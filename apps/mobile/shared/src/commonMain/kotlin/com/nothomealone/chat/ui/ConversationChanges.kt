package com.nothomealone.chat.ui

import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.Conversation
import com.nothomealone.di.AppScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** What a chat's options change: a screen wires them to its [ConversationChanges]; tests pass only those they follow. */
internal class ConversationActions(
    val onRename: (Conversation, String) -> Unit = { _, _ -> },
    val onAddMembers: (Conversation, List<String>) -> Unit = { _, _ -> },
    val onLeave: (Conversation) -> Unit = {},
    val onDelete: (Conversation) -> Unit = {},
)

/**
 * What a member changes about a chat from its options, on every screen that opens them: each runs in [appScope], so
 * leaving the screen doesn't stop it, a failure goes to [onNotice] as a [ChatNotice.Failed], and [onGone] hears that
 * the member left or deleted the chat.
 */
class ConversationChanges(
    private val repository: ChatRepository,
    private val appScope: AppScope,
    private val onNotice: suspend (ChatNotice) -> Unit,
    private val onGone: suspend () -> Unit = {},
) {
    /** The same name sends nothing. */
    fun onRename(
        conversation: Conversation,
        name: String,
    ) {
        val trimmed = name.trim()
        if (trimmed.isEmpty() || trimmed == conversation.name) return
        change { repository.renameConversation(conversation.id, trimmed) }
    }

    fun onAddMembers(
        conversation: Conversation,
        memberIds: List<String>,
    ) {
        if (memberIds.isEmpty()) return
        change {
            repository.addMembers(conversation.id, memberIds)
            onNotice(ChatNotice.MembersAdded)
        }
    }

    fun onLeave(conversation: Conversation) =
        change {
            repository.leaveConversation(conversation.id)
            onGone()
        }

    fun onDelete(conversation: Conversation) =
        change {
            repository.deleteConversation(conversation.id)
            onGone()
        }

    internal fun actions() =
        ConversationActions(onRename = ::onRename, onAddMembers = ::onAddMembers, onLeave = ::onLeave, onDelete = ::onDelete)

    private fun change(action: suspend () -> Unit) {
        appScope.launch {
            try {
                action()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                onNotice(ChatNotice.Failed(exception))
            }
        }
    }
}
