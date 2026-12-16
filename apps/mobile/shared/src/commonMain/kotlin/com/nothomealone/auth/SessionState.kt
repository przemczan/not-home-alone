package com.nothomealone.auth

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

/** The signed-in member, as `GET /api/v1/session` names them. */
@Serializable
data class SignedInMember(
    val id: String,
    val displayName: String,
    val isAdmin: Boolean,
)

@Serializable
data class Family(
    /** The family's name, null until an admin sets one. */
    val name: String?,
)
