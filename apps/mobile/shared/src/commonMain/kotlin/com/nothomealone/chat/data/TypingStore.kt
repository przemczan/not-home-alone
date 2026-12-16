package com.nothomealone.chat.data

import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.live.LiveEvent
import com.nothomealone.live.stringField
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlin.time.Clock
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds
import kotlin.time.Instant

/** How long a member shows as typing after their last `chat.typing`. */
val TYPING_SHOWN: Duration = 5.seconds

/** How often the member's own typing is told, at most, as the web's composer does. */
val TYPING_SEND_INTERVAL: Duration = 3.seconds

/**
 * Who is typing in each conversation, in the order they started, as the live `chat.typing` events tell it
 * (ported from the web's typing-store.ts). It holds only what the next few seconds show, nothing the
 * server keeps, and forgets it all on sign-out.
 */
class TypingStore(
    private val scope: CoroutineScope,
) : SignOutCleaner {
    private val typing = MutableStateFlow<Map<String, List<String>>>(emptyMap())
    private val expiries = mutableMapOf<Pair<String, String>, Job>()
    private val lock = Mutex()

    /**
     * The members typing in [conversationId], in the order they started, never [viewerId]: the server
     * sends the event to the whole audience, and another device of theirs may be typing.
     */
    fun typingIn(
        conversationId: String,
        viewerId: String?,
    ): Flow<List<String>> =
        typing
            .map { shown -> shown[conversationId].orEmpty().filter { it != viewerId } }
            .distinctUntilChanged()

    /** The live handler of `chat.typing`; an event without its ids shows nobody. */
    suspend fun onLiveEvent(event: LiveEvent) {
        if (event.type != CHAT_TYPING_EVENT) return
        val conversationId = event.stringField("conversationId") ?: return
        val memberId = event.stringField("memberId") ?: return
        noteTyping(conversationId, memberId)
    }

    /** [memberId] typing in [conversationId], shown for [TYPING_SHOWN] from now. */
    suspend fun noteTyping(
        conversationId: String,
        memberId: String,
    ) {
        val key = conversationId to memberId
        lock.withLock {
            expiries.remove(key)?.cancel()
            expiries[key] =
                scope.launch {
                    delay(TYPING_SHOWN)
                    stopTyping(conversationId, memberId)
                }
            typing.update { shown ->
                val members = shown[conversationId].orEmpty()
                if (memberId in members) shown else shown + (conversationId to members + memberId)
            }
        }
    }

    /** [memberId] no longer shows as typing in [conversationId], as once their message arrived. */
    suspend fun stopTyping(
        conversationId: String,
        memberId: String,
    ) {
        lock.withLock {
            // Not cancelled when it is the expiry itself that stops them.
            expiries.remove(conversationId to memberId)?.takeIf { it != currentCoroutineContext()[Job] }?.cancel()
            typing.update { shown ->
                val rest = shown[conversationId].orEmpty() - memberId
                if (rest.isEmpty()) shown - conversationId else shown + (conversationId to rest)
            }
        }
    }

    override suspend fun clear() {
        lock.withLock {
            expiries.values.forEach { it.cancel() }
            expiries.clear()
            typing.value = emptyMap()
        }
    }
}

/**
 * Takes a member off the typing line once their message arrives (the web's `useStopTypingOnPost`). The
 * posted event names the message, not its author, so this watches the conversation's messages instead:
 * each newer than the newest seen before stops its author typing. Older pages loading change nothing, and
 * the first load stops no one; a conversation loaded with no messages yet counts as seen.
 */
class StopTypingOnPost(
    private val conversationId: String,
    private val typingStore: TypingStore,
) {
    private var seen = false
    private var newestSeenId: String? = null

    /** Takes in the conversation's messages, oldest first, as they load. */
    suspend fun onMessages(messages: List<Message>) {
        val newestId = messages.lastOrNull()?.id
        if (seen && newestSeenId == newestId) return
        val wasSeen = seen
        val previousId = newestSeenId
        seen = true
        newestSeenId = newestId
        if (!wasSeen) return
        val index = if (previousId == null) -1 else messages.indexOfFirst { it.id == previousId }
        if (previousId != null && index < 0) return
        messages.drop(index + 1).forEach { typingStore.stopTyping(conversationId, it.authorId) }
    }
}

/** Lets the member's typing be told once every [TYPING_SEND_INTERVAL] per conversation, no more. */
class TypingThrottle(
    private val clock: Clock,
) {
    private val lastTold = mutableMapOf<String, Instant>()
    private val lock = Mutex()

    /** Whether to tell typing in [conversationId] now; a yes counts as told. */
    suspend fun mayTell(conversationId: String): Boolean =
        lock.withLock {
            val now = clock.now()
            val last = lastTold[conversationId]
            if (last != null && now - last < TYPING_SEND_INTERVAL) {
                false
            } else {
                lastTold[conversationId] = now
                true
            }
        }
}

/** The live event of someone typing (packages/contracts/src/chat/events.ts). */
const val CHAT_TYPING_EVENT: String = "chat.typing"
