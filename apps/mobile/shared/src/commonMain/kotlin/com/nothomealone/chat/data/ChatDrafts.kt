package com.nothomealone.chat.data

import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.ui.mentions.MentionValue
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update

/**
 * What the composer holds in one conversation: the text not sent yet, and the message it replies to or
 * edits; at most one of the two. While editing, [setAside] is what the member had typed before, which the
 * composer gets back once the edit is saved or cancelled.
 */
data class ComposerDraft(
    val value: MentionValue = MentionValue(),
    val replyTo: Message? = null,
    val editing: Message? = null,
    val setAside: ComposerDraft? = null,
) {
    val isEmpty: Boolean get() = value.isBlank && replyTo == null && editing == null

    /** [message]'s text, [value], under the edit strip, with what was typed before set aside. */
    fun editing(
        message: Message,
        value: MentionValue,
    ): ComposerDraft = ComposerDraft(value = value, editing = message, setAside = if (editing != null) setAside else this)

    /** What the composer holds once the edit ends: what was set aside, else nothing. */
    fun afterEdit(): ComposerDraft = setAside ?: ComposerDraft()
}

/**
 * What the member has typed and not sent, by conversation, for as long as the app runs (ported from the
 * web's draft-store.ts, with the reply and the edit kept too): leaving a conversation and coming back finds
 * it where it was. Nothing is kept on the phone (docs/mobile-app/decisions/0006); signing out forgets it.
 */
class ChatDrafts : SignOutCleaner {
    private val drafts = MutableStateFlow<Map<String, ComposerDraft>>(emptyMap())

    fun draftOf(conversationId: String): ComposerDraft = drafts.value[conversationId] ?: ComposerDraft()

    /** Keeps [draft] for [conversationId]; an empty one is forgotten. */
    fun keep(
        conversationId: String,
        draft: ComposerDraft,
    ) {
        drafts.update { kept -> if (draft.isEmpty) kept - conversationId else kept + (conversationId to draft) }
    }

    override suspend fun clear() {
        drafts.value = emptyMap()
    }
}
