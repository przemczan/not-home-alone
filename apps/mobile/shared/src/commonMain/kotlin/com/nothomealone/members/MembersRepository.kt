package com.nothomealone.members

import com.nothomealone.api.models.ListMembers200ResponseMembersInner
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.NotSignedInException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow

/** A member of the family as the modules name and draw them. */
data class Member(
    val id: String,
    val displayName: String,
    /** Their colour on their avatar: a member colour's name, such as `teal`, or a `#rrggbb` they picked. */
    val colour: String,
    /** Where their photo loads from, a whole URL; null shows their initials. */
    val avatarUrl: String?,
    val state: MemberState,
    /** A Parent or a Child; null where a screen made the member without it. */
    val role: MemberRole? = null,
)

enum class MemberState { Active, SetupPending, Disabled, Removed }

/**
 * Every member of the family, removed ones too, which chat, notes and the other modules name, through the
 * QueryCache in memory only (docs/mobile-app/decisions/0006).
 */
interface MembersRepository {
    val members: Flow<LoadState<List<Member>>>
}

/** The members' QueryCache key; it belongs to no module, so switching one off doesn't load it again. */
object MembersQueries {
    const val MEMBERS = "members"
}

class ApiMembersRepository(
    queryCache: QueryCache,
    private val signedInApi: SignedInApi,
    private val session: StateFlow<SessionState>,
) : MembersRepository {
    // Made once, so screens collecting it again share one load.
    override val members: Flow<LoadState<List<Member>>> =
        queryCache.observe(MembersQueries.MEMBERS) {
            val origin = origin()
            signedInApi
                .api()
                .listMembers()
                .body()
                .members
                .mapNotNull { it.toMember(origin) }
        }

    /** The signed-in server's origin, which makes a photo's path a whole URL. */
    private fun origin(): String = (session.value as? SessionState.SignedIn ?: throw NotSignedInException()).server.origin
}

/** A member as the app draws them; [origin] makes their photo's path a whole URL. */
internal fun ListMembers200ResponseMembersInner.toMember(origin: String): Member? =
    id?.let { memberId ->
        Member(
            id = memberId,
            displayName = displayName,
            colour = customColour ?: colour.value,
            avatarUrl = avatarUrl?.let { origin + it },
            state =
                when (state) {
                    ListMembers200ResponseMembersInner.State.active -> MemberState.Active
                    ListMembers200ResponseMembersInner.State.setupMinusPending -> MemberState.SetupPending
                    ListMembers200ResponseMembersInner.State.disabled -> MemberState.Disabled
                    ListMembers200ResponseMembersInner.State.removed -> MemberState.Removed
                },
            role =
                when (role) {
                    ListMembers200ResponseMembersInner.Role.parent -> MemberRole.Parent
                    ListMembers200ResponseMembersInner.Role.child -> MemberRole.Child
                },
        )
    }
