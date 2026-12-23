package com.nothomealone.admin.data

import com.nothomealone.data.cache.LoadState
import com.nothomealone.settings.signinmethods.data.SsoLinkItem
import com.nothomealone.shell.confirm.RecentSignInResult
import kotlinx.coroutines.flow.Flow

/**
 * Every admin call of the app: the members and invitations, a member's profile,
 * permissions, sign-in and access, the family's settings and the modules, kept in memory only under
 * [AdminQueries].
 *
 * Each write the server marks `recentSignIn` (`x-recent-sign-in` in packages/contracts/openapi.json) runs
 * through the shared Confirm it's you sheet ([com.nothomealone.shell.confirm.RecentSignIn]) and answers how it
 * ended: [RecentSignInResult.Done] once made, at once or after the member confirmed; Cancelled or HandedOff
 * when it wasn't, which leaves everything as it was. Every write throws the server's other refusals as
 * [com.nothomealone.data.api.ApiProblemException]; [toAdminRefusal] names those the screens explain.
 *
 * A change to a member loads the family's members again, [AdminQueries.MEMBERS] and the modules' shared
 * [com.nothomealone.members.MembersQueries.MEMBERS], so names and avatars follow everywhere.
 */
interface AdminRepository {
    val members: Flow<LoadState<List<AdminMember>>>

    /** The open invitations, an admin's only. */
    val invitations: Flow<LoadState<List<Invitation>>>

    suspend fun refreshMembers()

    suspend fun refreshInvitations()

    suspend fun createInvitation(invitation: NewInvitation): RecentSignInResult<IssuedInvitation>

    /** "Send again": emails the invitation once more, with a new link; the old one stops working. */
    suspend fun sendInvitationEmail(invitationId: String): RecentSignInResult<IssuedInvitation>

    suspend fun revokeInvitation(invitationId: String): RecentSignInResult<Unit>

    /** "Create the account": the member and their set-up link. */
    suspend fun addMember(member: NewMember): RecentSignInResult<AddedMember>

    /** Answers once the family's list shows the change, as setting and removing their photo do. */
    suspend fun changeMemberProfile(
        memberId: String,
        change: MemberProfileChange,
    ): AdminMember

    /** Uploads [jpeg] via tus and makes it the member's photo; a refusal is the `avatar-unusable` problem. */
    suspend fun setMemberPhoto(
        memberId: String,
        jpeg: ByteArray,
    ): AdminMember

    suspend fun removeMemberPhoto(memberId: String): AdminMember

    /** What the member may do in each module that is on. */
    fun memberPermissions(memberId: String): Flow<LoadState<List<MemberPermission>>>

    suspend fun refreshMemberPermissions(memberId: String)

    /** Saves [changes], the new permission of each module changed, by its key, all at once. */
    suspend fun setMemberPermissions(
        memberId: String,
        changes: Map<String, ModulePermission>,
    ): RecentSignInResult<List<MemberPermission>>

    /** "Create set-up link": a new 24-hour link, and older ones stop working. */
    suspend fun issueSetupLink(memberId: String): RecentSignInResult<IssuedLink>

    /** "Set one-time password": every session of the member's ends. */
    suspend fun setOneTimePassword(
        memberId: String,
        password: String,
    ): RecentSignInResult<Unit>

    /** The member's linked sign-ins. */
    fun memberSsoLinks(memberId: String): Flow<LoadState<List<SsoLinkItem>>>

    suspend fun refreshMemberSsoLinks(memberId: String)

    suspend fun unlinkMemberSso(
        memberId: String,
        linkId: String,
    ): RecentSignInResult<Unit>

    /** "Make admin" or "Remove admin". */
    suspend fun setMemberAdmin(
        memberId: String,
        isAdmin: Boolean,
    ): RecentSignInResult<AdminMember>

    /** "Disable" or "Enable account". */
    suspend fun setMemberDisabled(
        memberId: String,
        disabled: Boolean,
    ): RecentSignInResult<AdminMember>

    /** "End all sessions": answers how many ended. */
    suspend fun endMemberSessions(memberId: String): RecentSignInResult<Int>

    /** "Remove member": there is no Undo. */
    suspend fun removeMember(memberId: String): RecentSignInResult<Unit>

    val familySettings: Flow<LoadState<FamilySettings>>

    suspend fun refreshFamilySettings()

    /** Saves both at once; the session is read again, so the family's name follows everywhere. */
    suspend fun changeFamilySettings(settings: FamilySettings): RecentSignInResult<FamilySettings>

    /** Every module, in the server's order, on or off. */
    val modules: Flow<LoadState<List<ModuleSwitch>>>

    suspend fun refreshModules()

    /**
     * Switches the module of [key] on or off; switched off, those needing it go off too (modules 0016). The
     * enabled modules load again at once, so the bar, More and Rewards follow without waiting for the live event.
     */
    suspend fun switchModule(
        key: String,
        on: Boolean,
    ): RecentSignInResult<ModuleSwitch>
}
