package com.nothomealone.chat.ui

import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.members.Member
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.launch

/**
 * Opens the viewer's direct message with a member they tapped, made when there is none yet. Taps while one opens are
 * ignored; a failure goes to [onNotice], naming the member.
 */
class DirectMessageOpener(
    private val repository: ChatRepository,
    private val scope: CoroutineScope,
    private val onNotice: suspend (ChatNotice) -> Unit,
) {
    private val openedChannel = Channel<String>(Channel.BUFFERED)
    private var opening = false

    /** The id of each direct message opened, which the screen pushes at once. */
    val opened: Flow<String> = openedChannel.receiveAsFlow()

    fun onOpen(member: Member) {
        if (opening) return
        opening = true
        scope.launch {
            try {
                openedChannel.send(repository.openDirectMessage(member.id).id)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                onNotice(ChatNotice.DirectMessageFailed(member.displayName))
            } finally {
                opening = false
            }
        }
    }
}
