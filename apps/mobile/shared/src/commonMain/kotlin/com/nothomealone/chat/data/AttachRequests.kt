package com.nothomealone.chat.data

import com.nothomealone.auth.SignOutCleaner
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update

/** The conversations another screen asked to open ready to attach a file, as the files of one without any do. */
class AttachRequests : SignOutCleaner {
    private val requests = MutableStateFlow<Set<String>>(emptySet())

    fun ask(conversationId: String) = requests.update { it + conversationId }

    fun requestedIn(conversationId: String): Flow<Boolean> = requests.map { conversationId in it }.distinctUntilChanged()

    /** The conversation opened its attach panel. */
    fun taken(conversationId: String) = requests.update { it - conversationId }

    override suspend fun clear() {
        requests.value = emptySet()
    }
}
