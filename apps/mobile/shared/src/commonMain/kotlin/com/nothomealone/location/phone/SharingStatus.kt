package com.nothomealone.location.phone

import com.nothomealone.api.models.GetLocationSharing200Response
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.api.NotSignedInException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.members.MembersRepository
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_phone_names_and
import com.nothomealone.resources.location_phone_notification_connections
import com.nothomealone.resources.location_phone_notification_integrations
import com.nothomealone.resources.location_phone_notification_own_reminders
import com.nothomealone.resources.location_phone_notification_own_reminders_and_connections
import com.nothomealone.resources.location_phone_notification_own_reminders_and_integrations
import com.nothomealone.resources.location_phone_notification_people_and_integrations
import com.nothomealone.resources.location_phone_notification_people_and_own_reminders
import com.nothomealone.resources.location_phone_notification_people_own_reminders_and_integrations
import com.nothomealone.resources.location_phone_notification_text
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * The member's own sharing as the phone can tell it: whether it is on, whom it shows to ([viewers], for the
 * service's notification), whether they are a Child without control, and whether the one-time notice was shown.
 */
data class OwnSharingStatus(
    val sharing: OwnSharing,
    /** The end of the pause while [sharing] is paused; else null. */
    val pausedUntil: Instant?,
    /** The members who see the member's position now, in the family's order; none unless [sharing] is on. */
    val viewers: List<Member>,
    /** A Child whom no Parent lets decide: shares with every Parent, can't pause or stop (location 0002). */
    val childWithoutControl: Boolean,
    val noticeShown: Boolean,
    /** Whether the server has the one switch over every use of the location; not on an older one. */
    val oneSwitch: Boolean = false,
)

/**
 * Reads the member's sharing from `GET /api/v1/location/sharing` and the family's members, to tell whether
 * the location service should run, with whom it shares, and whether the one-time notice is due; and records
 * that notice with `POST /api/v1/location/sharing/notice-shown`.
 */
class SharingStatus(
    private val api: LocationPhoneApi,
    private val members: MembersRepository,
    private val session: StateFlow<SessionState>,
    private val clock: Clock,
) {
    /** Loads it now; fails as a load does, such as offline. */
    suspend fun load(): OwnSharingStatus {
        val me = (session.value as? SessionState.SignedIn ?: throw NotSignedInException()).member
        val sharing = api.sharing()
        return ownSharingStatus(me, sharing, family(), clock.now())
    }

    private suspend fun family(): List<Member> {
        val state = members.members.first { it !is LoadState.Loading }
        if (state is LoadState.Error) throw state.cause
        return (state as LoadState.Content).data
    }

    /** The one-time notice was shown, so it isn't again on any phone. */
    suspend fun markNoticeShown() {
        api.markNoticeShown()
    }
}

/**
 * The server's `ownSharingState` and viewers (apps/server/src/modules/location/domain/who-sees-whom.ts) as
 * far as the phone can tell: a viewer is any other active member, as the phone doesn't know their permission
 * on location. A Child without control shares with every Parent and the Children they chose, and can't pause
 * or stop; anyone else shares with whom they chose, unless stopped or paused. Active temporary shares add
 * their members. Nobody to see the member is off.
 */
internal fun ownSharingStatus(
    me: SignedInMember,
    sharing: GetLocationSharing200Response,
    family: List<Member>,
    now: Instant,
): OwnSharingStatus {
    val childWithoutControl = me.role == MemberRole.Child && sharing.decidesOwnLocation != true
    val pausedUntil = sharing.pausedUntil?.takeIf { !childWithoutControl && !sharing.stopped && it > now }
    val held =
        when {
            childWithoutControl -> null
            sharing.stopped -> OwnSharing.Off
            pausedUntil != null -> OwnSharing.Paused
            else -> null
        }
    val eligible = family.filter { it.id != me.id && it.state == MemberState.Active }
    val chosen = sharing.shareWith.toSet()
    val temporary =
        sharing.temporaryShares
            .filter { share -> share.from <= now && share.until.let { it == null || it > now } }
            .flatMap { it.memberIds }
            .toSet()
    val viewers =
        if (held != null) {
            emptyList()
        } else {
            eligible.filter { viewer ->
                val base = if (childWithoutControl && viewer.role == MemberRole.Parent) true else viewer.id in chosen
                base || viewer.id in temporary
            }
        }
    return OwnSharingStatus(
        sharing = held ?: if (viewers.isEmpty()) OwnSharing.Off else OwnSharing.On,
        pausedUntil = pausedUntil,
        viewers = viewers,
        childWithoutControl = childWithoutControl,
        noticeShown = sharing.noticeShown,
        oneSwitch = sharing.location != null,
    )
}

/** [names] as the language lists them, through [and]: "Anna", "Anna and Tomek", "Anna, Tomek and Ewa". */
inline fun joinNames(
    names: List<String>,
    and: (rest: String, last: String) -> String,
): String =
    when (names.size) {
        0 -> ""
        1 -> names.single()
        else -> and(names.dropLast(1).joinToString(", "), names.last())
    }

/** [names] listed in the app's language, outside a screen. */
suspend fun listNames(names: List<String>): String =
    joinNames(names) { rest, last -> getString(Res.string.location_phone_names_and, rest, last) }

/** The service's notification's text while [viewers] see the member: their names, and what [use] sends for beside them. */
suspend fun sharingNotificationText(
    viewers: List<Member>,
    use: PhoneUse.Sharing,
): String = getString(sharedUseText(use), listNames(viewers.map { it.displayName }))

/** The text that takes the viewers' names, for what [use] sends for beside them. */
internal fun sharedUseText(use: PhoneUse.Sharing): StringResource {
    val reminders = PrivatePurpose.OwnReminders in use.also
    val connections = PrivatePurpose.Connections in use.also
    return when {
        reminders && connections -> Res.string.location_phone_notification_people_own_reminders_and_integrations
        reminders -> Res.string.location_phone_notification_people_and_own_reminders
        connections -> Res.string.location_phone_notification_people_and_integrations
        else -> Res.string.location_phone_notification_text
    }
}

/** The service's notification's text while nobody in the family sees the location: what [use] sends it for. */
fun privateUseText(use: PhoneUse.Private): StringResource =
    when {
        PrivatePurpose.Connections !in use.purposes -> {
            Res.string.location_phone_notification_own_reminders
        }

        PrivatePurpose.OwnReminders !in use.purposes -> {
            if (use.oneSwitch) {
                Res.string.location_phone_notification_integrations
            } else {
                Res.string.location_phone_notification_connections
            }
        }

        use.oneSwitch -> {
            Res.string.location_phone_notification_own_reminders_and_integrations
        }

        else -> {
            Res.string.location_phone_notification_own_reminders_and_connections
        }
    }
