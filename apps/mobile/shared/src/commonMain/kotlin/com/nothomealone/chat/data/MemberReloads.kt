package com.nothomealone.chat.data

import com.nothomealone.members.Member
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Chat's safety net for a member it can't name: an author, a conversation's member or a read position
 * whose id isn't in the loaded member list, such as someone who joined while a `members-changed` event was
 * missed offline. The list is loaded again through [reload] once for each such id, never twice, so an id the
 * server doesn't know either doesn't load it again and again.
 */
class MemberReloads(
    private val reload: suspend () -> Unit,
) {
    private val mutex = Mutex()
    private val reloadedFor = mutableSetOf<String>()

    /** Loads the member list again when [memberIds] holds an id it wasn't loaded again for yet. */
    suspend fun reloadFor(memberIds: Set<String>) {
        if (memberIds.isEmpty()) return
        val unseen = mutex.withLock { memberIds.filter { reloadedFor.add(it) } }
        if (unseen.isNotEmpty()) reload()
    }
}

/** The ids of [memberIds] that [members] doesn't hold. */
fun unknownMemberIds(
    memberIds: Sequence<String>,
    members: List<Member>,
): Set<String> {
    val known = members.mapTo(HashSet()) { it.id }
    return memberIds.filterTo(LinkedHashSet()) { it.isNotEmpty() && it !in known }
}
