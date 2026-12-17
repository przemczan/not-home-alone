package com.nothomealone.chat.data

import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.chat.upload.Upload
import com.nothomealone.chat.upload.UploadState
import com.nothomealone.ui.mentions.MentionValue
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update

/**
 * What the composer holds in one conversation: the text not sent yet, and the message it replies to or
 * edits; at most one of the two. While editing, [setAside] is what the member had typed before, which the
 * composer gets back once the edit is saved or cancelled.
 *
 * [sendWhenUploaded] asks for the message to go by itself: once the conversation's upload tray holds files
 * and every one of them is uploaded, its view model sends the text with them and clears the flag, as if the
 * member had tapped Send. If a file fails first, the flag is cleared and the member sends by hand once they
 * retried or removed it. Share-in sets it, through [ChatDrafts.keep], for files shared with a message to go.
 */
data class ComposerDraft(
    val value: MentionValue = MentionValue(),
    val replyTo: Message? = null,
    val editing: Message? = null,
    val setAside: ComposerDraft? = null,
    val sendWhenUploaded: Boolean = false,
) {
    val isEmpty: Boolean get() = value.isBlank && replyTo == null && editing == null && !sendWhenUploaded

    /** [message]'s text, [value], under the edit strip, with what was typed before set aside. */
    fun editing(
        message: Message,
        value: MentionValue,
    ): ComposerDraft = ComposerDraft(value = value, editing = message, setAside = if (editing != null) setAside else this)

    /** What the composer holds once the edit ends: what was set aside, else nothing. */
    fun afterEdit(): ComposerDraft = setAside ?: ComposerDraft()

    /**
     * Whether Send is on with [uploads] in the tray (design 7.4, 7.5): an edit needs its text, as it carries
     * no files; a new message needs text or files, and every file uploaded, so none waiting, running or failed,
     * nor [filesComing], picked but not in the tray yet.
     */
    fun canSendWith(
        uploads: List<Upload>,
        filesComing: Boolean = false,
    ): Boolean =
        when {
            editing != null -> !value.isBlank
            filesComing -> false
            uploads.isEmpty() -> !value.isBlank
            else -> uploads.all { it.state is UploadState.Uploaded }
        }
}

/**
 * What the member has typed and not sent, by conversation, for as long as the app runs (ported from the
 * web's draft-store.ts, with the reply and the edit kept too): leaving a conversation and coming back finds
 * it where it was. Nothing is kept on the phone (docs/mobile-app/decisions/0006); signing out forgets it.
 */
class ChatDrafts : SignOutCleaner {
    private val drafts = MutableStateFlow<Map<String, ComposerDraft>>(emptyMap())

    fun draftOf(conversationId: String): ComposerDraft = drafts.value[conversationId] ?: ComposerDraft()

    /** [conversationId]'s draft as it changes, so an open conversation sees one kept from elsewhere, such as share-in. */
    fun draftChanges(conversationId: String): Flow<ComposerDraft> =
        drafts.map { it[conversationId] ?: ComposerDraft() }.distinctUntilChanged()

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
