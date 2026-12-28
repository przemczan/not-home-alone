package com.nothomealone.live

import com.nothomealone.justsayit.JustSayItQueries
import com.nothomealone.members.MembersQueries
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleQueries
import com.nothomealone.notifications.NotificationQueries

/**
 * The live-updates protocol without its socket (docs/live-updates/spec.md, Transport and events): where the
 * app stopped in the stream, the `subscribe` that resumes from there, and which cached queries each server
 * message makes out of date. It does no I/O, so it is tested apart from the reconnection logic.
 *
 * Where it stopped is kept in memory for the process's life, across reconnects and sign-ins, as the web
 * keeps it for the tab's: a new process has an empty QueryCache anyway.
 *
 * [invalidations] maps each event type to the QueryCache key prefixes the modules and screens registered
 * for it invalidate, besides the platform's own.
 */
class LiveProtocol(
    private val invalidations: Map<String, Set<String>>,
) {
    private var streamId: String? = null
    private var lastSequence = 0L

    /** The stream the last `subscribe` resumed, to tell a new stream (a server restart) when it answers. */
    private var resumedStreamId: String? = null

    /** Subscribes to [events], resuming where the app stopped once it has been subscribed to a stream. */
    fun subscribe(events: List<String>): SubscribeMessage {
        resumedStreamId = streamId
        return SubscribeMessage(events = events, resume = streamId?.let { Resume(it, lastSequence) })
    }

    /** Takes in what the server sent and answers what it makes out of date. */
    fun receive(message: ServerMessage): Invalidation =
        when (message) {
            is SubscribedMessage -> subscribed(message)

            is EventMessage -> event(message.event)

            // The server refuses only a subscription the app never sends, such as too many types; the web
            // ignores it too.
            is RefusedMessage -> Invalidation.None
        }

    private fun subscribed(message: SubscribedMessage): Invalidation {
        val newStream = resumedStreamId != null && resumedStreamId != message.streamId
        // The stream's head now: replayed events that follow are at most this, and a new stream counts afresh.
        streamId = message.streamId
        lastSequence = message.sequence
        return if (message.catchUp == CatchUp.RefetchAll || newStream) Invalidation.Everything else Invalidation.None
    }

    private fun event(event: LiveEvent): Invalidation {
        // Ephemeral events have no place in the stream, so they don't move where it resumes.
        event.sequence?.let { lastSequence = maxOf(lastSequence, it) }
        val prefixes = platformInvalidations(event) + invalidations[event.type].orEmpty()
        return if (prefixes.isEmpty()) Invalidation.None else Invalidation.Keys(prefixes)
    }

    /**
     * A module switched, or the member's permission on it changed: the enabled modules, the module's own
     * data, the notifications (which leave out an off module's) and what "Just say it" may suggest may all differ, as on
     * the web.
     */
    private fun platformInvalidations(event: LiveEvent): Set<String> =
        when (event.type) {
            MODULE_SWITCHED, PERMISSIONS_CHANGED -> {
                setOfNotNull(
                    ModuleQueries.ENABLED,
                    NotificationQueries.ROOT,
                    JustSayItQueries.OFFER,
                    event.stringField("moduleKey"),
                )
            }

            NOTIFICATIONS_CHANGED -> {
                setOf(NotificationQueries.ROOT)
            }

            // Someone joined or left, or their name, avatar, role or status changed.
            MEMBERS_CHANGED -> {
                setOf(MembersQueries.MEMBERS)
            }

            // The member changed their bar, on this device or another.
            BAR_CHANGED -> {
                setOf(ModuleQueries.BAR)
            }

            else -> {
                emptySet()
            }
        }

    companion object {
        const val MODULE_SWITCHED = "module-switched"
        const val PERMISSIONS_CHANGED = "permissions-changed"
        const val NOTIFICATIONS_CHANGED = "notifications-changed"
        const val MEMBERS_CHANGED = "members-changed"
        const val BAR_CHANGED = "bar-changed"

        /** The platform's own event types, which the app hears whatever screen is open. */
        val platformEvents: List<String> =
            listOf(MODULE_SWITCHED, PERMISSIONS_CHANGED, NOTIFICATIONS_CHANGED, MEMBERS_CHANGED, BAR_CHANGED)

        /**
         * The event types to subscribe to: the platform's, then those of the modules in [onBackStack], by
         * [moduleEvents] (module key to its types), at most [SUBSCRIBE_EVENTS_MAX].
         */
        fun eventTypes(
            moduleEvents: Map<String, Set<String>>,
            onBackStack: Set<String>,
        ): List<String> {
            val modules = moduleEvents.filterKeys { it in onBackStack }.values.flatten()
            return (platformEvents + modules).distinct().take(SUBSCRIBE_EVENTS_MAX)
        }

        /** Each module's live event types, by its key. */
        fun moduleEvents(entries: List<ModuleEntry>): Map<String, Set<String>> = entries.associate { it.key to it.liveEvents }

        /** What every event type invalidates, joined across the modules and screens that map it. */
        fun invalidations(entries: List<InvalidatesOnLiveEvents>): Map<String, Set<String>> =
            entries
                .flatMap { it.invalidations.entries }
                .groupBy({ it.key }, { it.value })
                .mapValues { (_, prefixes) -> prefixes.flatten().toSet() }
    }
}

/** What a server message makes out of date in the QueryCache. */
sealed interface Invalidation {
    data object None : Invalidation

    /** Every cached query: the missed events can't be replayed. */
    data object Everything : Invalidation

    /** The keys under these prefixes. */
    data class Keys(
        val prefixes: Set<String>,
    ) : Invalidation
}
