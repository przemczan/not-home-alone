package com.nothomealone.location.sharing

import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SignedInMember
import com.nothomealone.location.data.SharingChange
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.data.TemporaryShare
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import kotlin.time.Instant

/**
 * The member's own sharing as Your location shows it at [now] (docs/location/spec.md#who-sees-whom), as the
 * web's Sharing page reads it: [settings] with the family's [others] and whether the member [canEdit] Location.
 * A pause or a temporary share that ended by [now] is over, though the settings still hold it until they load again.
 */
data class YourSharing(
    val me: SignedInMember,
    val settings: SharingSettings,
    /** Every other member not removed with view or edit on Location, in the family's order: the only ones to name. */
    val others: List<Member>,
    /** Edit on Location: with view only, the member sees the map without sharing. */
    val canEdit: Boolean,
    val now: Instant,
) {
    /** A Child whom no Parent lets decide: shares with every Parent and can't pause or stop (location 0002). */
    val childWithoutControl: Boolean
        get() = me.role == MemberRole.Child && settings.decidesOwnLocation != true

    /** A Child a Parent lets decide, who shares as a Parent does and is reminded what Parents see. */
    val childWithControl: Boolean
        get() = me.role == MemberRole.Child && settings.decidesOwnLocation == true

    /**
     * Whether the member has the one switch over every use of their location
     * (docs/location/decisions/0012-one-location-switch.md): not on a server older than it, nor as a Child without control.
     */
    val hasSwitch: Boolean
        get() = settings.location != null && !childWithoutControl

    val stopped: Boolean
        get() = !childWithoutControl && settings.stopped

    /** The end of the pause, while one lasts. */
    val pausedUntil: Instant?
        get() = settings.pausedUntil?.takeIf { !childWithoutControl && !settings.stopped && it > now }

    val temporaryShares: List<TemporaryShare>
        get() = settings.temporaryShares.filter { share -> share.until.let { it == null || it > now } }

    /** Whom the member chose to share with. */
    val chosen: List<Member>
        get() = others.filter { it.id in settings.shareWith }

    /** Every Parent, whom a Child without control always shares with. */
    val parents: List<Member>
        get() = others.filter { it.role == MemberRole.Parent }

    /** The members "Who sees you" offers: a Child without control chooses only about the other Children. */
    val choosable: List<Member>
        get() = if (childWithoutControl) others.filter { it.role == MemberRole.Child } else others

    /** Who sees the member when they share, by choice or for a while: those a pause or a stop is about. */
    val seeing: List<Member>
        get() {
            val ids = settings.shareWith.toSet() + temporaryShares.flatMap { it.memberIds }
            return others.filter { it.id in ids }
        }

    /**
     * Who already sees the member, so isn't offered a temporary share: a Child's Parents always do. With the one switch
     * paused or off nobody does, so anyone may be picked.
     */
    val alreadySeeing: List<Member>
        get() =
            when {
                childWithoutControl -> (parents + seeing).distinct()
                hasSwitch && mode != YourLocationMode.On -> emptyList()
                else -> seeing
            }

    /** Whom "Share my location for a while" may add. */
    val shareForAWhileCandidates: List<Member>
        get() = others - alreadySeeing.toSet()

    /** Your location's one control (redesign B.3): off when stopped, paused while a pause lasts, else on. */
    val mode: YourLocationMode
        get() =
            when {
                stopped -> YourLocationMode.Off
                pausedUntil != null -> YourLocationMode.Paused
                else -> YourLocationMode.On
            }

    /** Whether the member shares now with anyone active: what the phone sends positions for. */
    val on: Boolean
        get() = !stopped && pausedUntil == null && alreadySeeing.any { it.state == MemberState.Active }

    /**
     * The settings now, whole, with [change] made to them: the server takes them only whole. A Child without
     * control has no pause or stop to keep, and an ended pause isn't kept.
     */
    fun changed(change: SharingChange.() -> SharingChange): SharingChange =
        SharingChange(
            shareWith = settings.shareWith,
            pausedUntil = pausedUntil,
            stopped = stopped,
            checkInRecipients = settings.checkInRecipients,
        ).change()

    /** These settings once the server keeps [change]. */
    fun with(change: SharingChange): YourSharing = copy(settings = settings.with(change))

    /** These settings once [share] starts. */
    fun with(share: TemporaryShare): YourSharing = copy(settings = settings.copy(temporaryShares = settings.temporaryShares + share))

    /** These settings once [memberId] is in no temporary share. */
    fun notForAWhile(memberId: String): YourSharing {
        val left = settings.temporaryShares.map { it.copy(memberIds = it.memberIds - memberId) }
        return copy(settings = settings.copy(temporaryShares = left))
    }
}

/** Your location's state as its On / Paused / Off control shows it (redesign B.3). */
enum class YourLocationMode { On, Paused, Off }

/** [ids] with [id] added when [on], else taken out, in the order they were. */
internal fun toggled(
    ids: List<String>,
    id: String,
    on: Boolean,
): List<String> = if (on) (ids - id) + id else ids - id
