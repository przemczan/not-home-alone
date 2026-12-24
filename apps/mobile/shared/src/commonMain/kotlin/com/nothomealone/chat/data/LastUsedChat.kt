package com.nothomealone.chat.data

import com.nothomealone.auth.SignOutCleaner
import kotlinx.coroutines.flow.MutableStateFlow

/**
 * The chat the member opened or sent something to last, already picked where they send something to a chat. It is known
 * for as long as the app runs, as nothing of chat is kept on the phone (docs/mobile-app/decisions/0006).
 */
class LastUsedChat : SignOutCleaner {
    private val used = MutableStateFlow<String?>(null)

    /** Null until one was used since the app started. */
    val conversationId: String? get() = used.value

    fun onUsed(conversationId: String) {
        used.value = conversationId
    }

    override suspend fun clear() {
        used.value = null
    }
}
