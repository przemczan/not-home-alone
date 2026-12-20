package com.nothomealone.auth

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Where the app stands with its server; the app routes on it. */
sealed interface SessionState {
    /** The kept address and token are still being read. */
    data object Starting : SessionState

    /** No server chosen yet: design 1.1, with [lastServer] filled in after "Change". */
    data class NoServer(
        val lastServer: ServerAddress? = null,
    ) : SessionState

    /** A server, but no session on it: design 1.3. */
    data class SignedOut(
        val server: ServerAddress,
    ) : SessionState

    data class SignedIn(
        val server: ServerAddress,
        val member: SignedInMember,
        val family: Family,
    ) : SessionState
}

/**
 * The signed-in member, as `GET /api/v1/session` names them. The fields after [isAdmin] are null in a
 * profile kept before they were added, until the session is read again.
 */
@Serializable
data class SignedInMember(
    val id: String,
    val displayName: String,
    val isAdmin: Boolean,
    val role: MemberRole? = null,
    /** The profile's UI language, as an ISO 639-1 code; null follows the instance's default. */
    val language: String? = null,
    /** The member's colour on their avatar: a member colour's name, such as `teal`, or a `#rrggbb` they picked. */
    val colour: String? = null,
    /** Where their avatar photo downloads, as `/api/v1/files/<id>`; null shows their initials. */
    val avatarUrl: String? = null,
    /** An admin with no second step yet, who acts as a Parent until they add one (design 13.9). */
    val secondFactorEnrolmentRequired: Boolean = false,
    /** An admin with a second step but no recovery codes, who acts as a Parent until they save them (13.9). */
    val recoveryCodesRequired: Boolean = false,
)

@Serializable
enum class MemberRole {
    @SerialName("parent")
    Parent,

    @SerialName("child")
    Child,
}

@Serializable
data class Family(
    /** The family's name, null until an admin sets one. */
    val name: String?,
    /**
     * The family's IANA time zone, such as `Europe/Warsaw`, which the calendar offers as "Show family time";
     * null in a profile kept before it was added, until the session is read again.
     */
    val timeZone: String? = null,
)
