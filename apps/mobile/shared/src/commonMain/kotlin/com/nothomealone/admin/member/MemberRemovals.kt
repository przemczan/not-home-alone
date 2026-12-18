package com.nothomealone.admin.member

import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.receiveAsFlow

/**
 * The members a member's page removed (design 14.13), by their display name, for Members to say so once the
 * page has gone back to it: "Removed {{name}} from the family.".
 */
class MemberRemovals {
    private val channel = Channel<String>(Channel.BUFFERED)

    val removed: Flow<String> = channel.receiveAsFlow()

    fun removed(displayName: String) {
        channel.trySend(displayName)
    }
}
