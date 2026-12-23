package com.nothomealone.admin.data

import com.nothomealone.admin.AdminWebPaths
import com.nothomealone.api.models.AddMember201ResponseSetupLink
import com.nothomealone.api.models.AddMemberRequest
import com.nothomealone.api.models.ChangeFamilySettingsRequest
import com.nothomealone.api.models.CreateInvitation201Response
import com.nothomealone.api.models.CreateInvitation201ResponseEmailOneOf
import com.nothomealone.api.models.CreateInvitation201ResponseEmailOneOf1
import com.nothomealone.api.models.CreateInvitation201ResponseEmailOneOf2
import com.nothomealone.api.models.CreateInvitation201ResponseEmailOneOf3
import com.nothomealone.api.models.CreateInvitation201ResponseInvitation
import com.nothomealone.api.models.CreateInvitationRequest
import com.nothomealone.api.models.GetMemberPermissions200ResponsePermissionsInner
import com.nothomealone.api.models.ListInvitations200ResponseInvitationsInner
import com.nothomealone.api.models.ListMembers200ResponseMembersInner
import com.nothomealone.api.models.ListMembers200ResponseMembersInnerBirthday
import com.nothomealone.api.models.ListModules200ResponseModulesInner
import com.nothomealone.api.models.SetMemberAdminRequest
import com.nothomealone.api.models.SetMemberDisabledRequest
import com.nothomealone.api.models.SetMemberPermissions200ResponsePermissionsInner
import com.nothomealone.api.models.SetOneTimePasswordRequest
import com.nothomealone.api.models.SetOwnAvatarRequest
import com.nothomealone.api.models.SwitchModule200Response
import com.nothomealone.api.models.SwitchModuleRequest
import com.nothomealone.api.models.UpdateOwnProfile200Response
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.Family
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.calendar.data.CalendarQueries
import com.nothomealone.data.api.NotSignedInException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.data.upload.TusClient
import com.nothomealone.members.MemberState
import com.nothomealone.members.MembersQueries
import com.nothomealone.modules.ModuleQueries
import com.nothomealone.profile.Birthday
import com.nothomealone.settings.signinmethods.data.SsoLinkItem
import com.nothomealone.settings.signinmethods.data.toSsoLinkItem
import com.nothomealone.shell.confirm.ConfirmedAct
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.shell.confirm.RecentSignInRunner
import io.ktor.utils.io.ByteReadChannel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow

/**
 * [AdminRepository] on the server's API. Lists load through the QueryCache; a write whose answer is the whole
 * new data puts it in place, and the others invalidate what they changed. Each guarded write's own invalidations
 * run inside its [RecentSignInRunner.run], so a write the member doesn't confirm changes nothing.
 */
class ApiAdminRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
    private val authRepository: AuthRepository,
    private val tusClient: TusClient,
    private val recentSignIn: RecentSignInRunner,
) : AdminRepository {
    // The flows are made once, so a screen collecting one again on recomposition doesn't load again after an error.

    override val members: Flow<LoadState<List<AdminMember>>> =
        queryCache.observe(AdminQueries.MEMBERS) {
            val origin = origin()
            signedInApi
                .api()
                .listMembers()
                .body()
                .members
                .mapNotNull { it.toAdminMember(origin) }
        }

    override val invitations: Flow<LoadState<List<Invitation>>> =
        queryCache.observe(AdminQueries.INVITATIONS) {
            signedInApi
                .api()
                .listInvitations()
                .body()
                .invitations
                .map { it.toInvitation() }
        }

    override val familySettings: Flow<LoadState<FamilySettings>> =
        queryCache.observe(AdminQueries.FAMILY) {
            val settings = signedInApi.api().getFamilySettings().body()
            FamilySettings(name = settings.name, timeZone = settings.timeZone)
        }

    override val modules: Flow<LoadState<List<ModuleSwitch>>> =
        queryCache.observe(AdminQueries.MODULES) {
            signedInApi
                .api()
                .listModules()
                .body()
                .modules
                .mapNotNull { it.toModuleSwitch() }
        }

    override suspend fun refreshMembers() = queryCache.refresh(AdminQueries.MEMBERS)

    override suspend fun refreshInvitations() = queryCache.refresh(AdminQueries.INVITATIONS)

    override suspend fun refreshFamilySettings() = queryCache.refresh(AdminQueries.FAMILY)

    override suspend fun refreshModules() = queryCache.refresh(AdminQueries.MODULES)

    override suspend fun createInvitation(invitation: NewInvitation): RecentSignInResult<IssuedInvitation> =
        recentSignIn.run(AdminWebPaths.MEMBERS, ConfirmedAct.ManagingMembers) {
            val role = if (invitation.role == MemberRole.Parent) CreateInvitationRequest.Role.parent else CreateInvitationRequest.Role.child
            val language = CreateInvitationRequest.Language.entries.firstOrNull { it.value == invitation.language }
            val request = CreateInvitationRequest(role, invitation.lifetimeInDays, invitation.email, language)
            val issued =
                signedInApi
                    .api()
                    .createInvitation(request)
                    .body()
                    .toIssuedInvitation()
            queryCache.invalidate(AdminQueries.INVITATIONS)
            issued
        }

    override suspend fun sendInvitationEmail(invitationId: String): RecentSignInResult<IssuedInvitation> =
        recentSignIn.run(AdminWebPaths.MEMBERS, ConfirmedAct.ManagingMembers) {
            val issued =
                signedInApi
                    .api()
                    .sendInvitationEmail(invitationId)
                    .body()
                    .toIssuedInvitation()
            queryCache.invalidate(AdminQueries.INVITATIONS)
            issued
        }

    override suspend fun revokeInvitation(invitationId: String): RecentSignInResult<Unit> =
        recentSignIn.run(AdminWebPaths.MEMBERS, ConfirmedAct.ManagingMembers) {
            signedInApi.api().revokeInvitation(invitationId)
            queryCache.invalidate(AdminQueries.INVITATIONS)
        }

    override suspend fun addMember(member: NewMember): RecentSignInResult<AddedMember> =
        recentSignIn.run(AdminWebPaths.MEMBERS, ConfirmedAct.ManagingMembers) {
            val request =
                AddMemberRequest(
                    username = member.username,
                    displayName = member.displayName,
                    role = if (member.role == MemberRole.Parent) AddMemberRequest.Role.parent else AddMemberRequest.Role.child,
                )
            val origin = origin()
            val added = signedInApi.api().addMember(request).body()
            membersChanged()
            AddedMember(
                member = checkNotNull(added.member.toAdminMember(origin)) { "The added member has no id" },
                setupLink = added.setupLink.toIssuedLink(),
            )
        }

    override fun memberProfile(memberId: String): Flow<LoadState<MemberProfile>> =
        queryCache.observe(AdminQueries.memberProfile(memberId)) {
            val origin = origin()
            signedInApi
                .api()
                .getMemberProfile(memberId)
                .body()
                .toMemberProfile(origin)
        }

    override suspend fun refreshMemberProfile(memberId: String) = queryCache.refresh(AdminQueries.memberProfile(memberId))

    override suspend fun changeMemberProfile(
        memberId: String,
        change: MemberProfileChange,
    ): MemberProfile {
        val origin = origin()
        // By hand, not the generated request: it leaves nulls out, and null is how a birthday is cleared.
        val profile =
            signedInApi
                .api(::AdminApi)
                .updateMemberProfile(memberId, memberProfileBody(change))
                .body()
                .toMemberProfile(origin)
        return profileChanged(memberId, profile)
    }

    override suspend fun setMemberPhoto(
        memberId: String,
        jpeg: ByteArray,
    ): MemberProfile {
        // A photo is small: one request, and a failed upload starts again from zero.
        val upload = tusClient.create(length = jpeg.size.toLong(), fileName = PHOTO_FILE_NAME, fileType = PHOTO_FILE_TYPE)
        val fileId =
            try {
                tusClient.append(upload.location, ByteReadChannel(jpeg))
            } catch (exception: Exception) {
                if (exception !is CancellationException) runCatching { tusClient.cancel(upload.location) }
                throw exception
            }
        val origin = origin()
        val profile =
            signedInApi
                .api()
                .setMemberAvatar(memberId, SetOwnAvatarRequest(fileId))
                .body()
                .toMemberProfile(origin)
        return profileChanged(memberId, profile)
    }

    override suspend fun removeMemberPhoto(memberId: String): MemberProfile {
        val origin = origin()
        val profile =
            signedInApi
                .api()
                .removeMemberAvatar(memberId)
                .body()
                .toMemberProfile(origin)
        return profileChanged(memberId, profile)
    }

    override fun memberPermissions(memberId: String): Flow<LoadState<List<MemberPermission>>> =
        queryCache.observe(AdminQueries.memberPermissions(memberId)) {
            signedInApi
                .api()
                .getMemberPermissions(memberId)
                .body()
                .permissions
                .map { it.toMemberPermission() }
        }

    override suspend fun refreshMemberPermissions(memberId: String) = queryCache.refresh(AdminQueries.memberPermissions(memberId))

    override suspend fun setMemberPermissions(
        memberId: String,
        changes: Map<String, ModulePermission>,
    ): RecentSignInResult<List<MemberPermission>> =
        recentSignIn.run(AdminWebPaths.member(memberId), ConfirmedAct.ManagingMembers) {
            val permissions =
                signedInApi
                    .api(::AdminApi)
                    .setMemberPermissions(memberId, changes)
                    .body()
                    .permissions
                    .mapNotNull { it.toMemberPermission() }
            queryCache.put(AdminQueries.memberPermissions(memberId), permissions)
            membersChanged()
            permissions
        }

    override suspend fun issueSetupLink(memberId: String): RecentSignInResult<IssuedLink> =
        recentSignIn.run(AdminWebPaths.member(memberId), ConfirmedAct.ManagingMembers) {
            val link =
                signedInApi
                    .api()
                    .issueMemberSetupLink(memberId)
                    .body()
                    .toIssuedLink()
            membersChanged()
            link
        }

    override suspend fun setOneTimePassword(
        memberId: String,
        password: String,
    ): RecentSignInResult<Unit> =
        recentSignIn.run(AdminWebPaths.member(memberId), ConfirmedAct.ManagingMembers) {
            signedInApi.api().setOneTimePassword(memberId, SetOneTimePasswordRequest(password))
            membersChanged()
        }

    override fun memberSsoLinks(memberId: String): Flow<LoadState<List<SsoLinkItem>>> =
        queryCache.observe(AdminQueries.memberSsoLinks(memberId)) {
            signedInApi
                .api()
                .listMemberSsoLinks(memberId)
                .body()
                .links
                .map { it.toSsoLinkItem() }
        }

    override suspend fun refreshMemberSsoLinks(memberId: String) = queryCache.refresh(AdminQueries.memberSsoLinks(memberId))

    override suspend fun unlinkMemberSso(
        memberId: String,
        linkId: String,
    ): RecentSignInResult<Unit> =
        recentSignIn.run(AdminWebPaths.member(memberId), ConfirmedAct.ManagingMembers) {
            signedInApi.api().unlinkMemberSso(memberId, linkId)
            queryCache.invalidate(AdminQueries.memberSsoLinks(memberId))
            membersChanged()
        }

    override suspend fun setMemberAdmin(
        memberId: String,
        isAdmin: Boolean,
    ): RecentSignInResult<AdminMember> =
        recentSignIn.run(AdminWebPaths.member(memberId), ConfirmedAct.ManagingMembers) {
            val origin = origin()
            val member = signedInApi.api().setMemberAdmin(memberId, SetMemberAdminRequest(isAdmin)).body()
            memberChanged(memberId)
            checkNotNull(member.toAdminMember(origin)) { "The member has no id" }
        }

    override suspend fun setMemberDisabled(
        memberId: String,
        disabled: Boolean,
    ): RecentSignInResult<AdminMember> =
        recentSignIn.run(AdminWebPaths.member(memberId), ConfirmedAct.ManagingMembers) {
            val origin = origin()
            val member = signedInApi.api().setMemberDisabled(memberId, SetMemberDisabledRequest(disabled)).body()
            memberChanged(memberId)
            checkNotNull(member.toAdminMember(origin)) { "The member has no id" }
        }

    override suspend fun endMemberSessions(memberId: String): RecentSignInResult<Int> =
        recentSignIn.run(AdminWebPaths.member(memberId), ConfirmedAct.ManagingMembers) {
            val count =
                signedInApi
                    .api()
                    .endMemberSessions(memberId)
                    .body()
                    .count
                    .toInt()
            membersChanged()
            count
        }

    override suspend fun removeMember(memberId: String): RecentSignInResult<Unit> =
        recentSignIn.run(AdminWebPaths.member(memberId), ConfirmedAct.ManagingMembers) {
            signedInApi.api().removeMember(memberId)
            membersChanged()
        }

    override suspend fun changeFamilySettings(settings: FamilySettings): RecentSignInResult<FamilySettings> =
        recentSignIn.run(AdminWebPaths.FAMILY, ConfirmedAct.ChangingFamily) {
            // The route takes an empty name for none.
            val request = ChangeFamilySettingsRequest(name = settings.name.orEmpty(), timeZone = settings.timeZone)
            val changed = signedInApi.api().changeFamilySettings(request).body()
            val saved = FamilySettings(name = changed.name, timeZone = changed.timeZone)
            queryCache.put(AdminQueries.FAMILY, saved)
            // The top bar's name and the calendar's family time follow from the answer itself.
            authRepository.familyChanged(Family(name = saved.name, timeZone = saved.timeZone))
            saved
        }

    override suspend fun switchModule(
        key: String,
        on: Boolean,
    ): RecentSignInResult<ModuleSwitch> =
        recentSignIn.run(AdminWebPaths.MODULES, ConfirmedAct.SwitchingModule) {
            val switched =
                signedInApi
                    .api()
                    .switchModule(key, SwitchModuleRequest(on))
                    .body()
                    .toModuleSwitch(key)
            // Switched off, those needing it went off too: the whole list loads again before the switch answers, so
            // the screen's switch never shows its old place between the answer and the list.
            queryCache.refresh(AdminQueries.MODULES)
            queryCache.refresh(ModuleQueries.ENABLED)
            switched
        }

    /**
     * The profile the server answered, kept in place, and the members' lists loaded again, with the calendar, whose
     * birthdays and events show the member's birthday, name and photo (no live event says so), as the web does.
     */
    private suspend fun profileChanged(
        memberId: String,
        profile: MemberProfile,
    ): MemberProfile {
        queryCache.put(AdminQueries.memberProfile(memberId), profile)
        membersChanged()
        queryCache.invalidate(CalendarQueries.ROOT)
        return profile
    }

    /**
     * A change to what the member's page shows from the family's list, and may show in their profile too, such as
     * their state. The list loads again before the write answers, so the page never shows the old state once the
     * write is done, and a second tap meanwhile makes the opposite change rather than the same one again.
     */
    private suspend fun memberChanged(memberId: String) {
        queryCache.invalidate(AdminQueries.memberProfile(memberId))
        queryCache.invalidate(MembersQueries.MEMBERS)
        queryCache.refresh(AdminQueries.MEMBERS)
    }

    private fun membersChanged() {
        queryCache.invalidate(AdminQueries.MEMBERS)
        queryCache.invalidate(MembersQueries.MEMBERS)
    }

    /** The signed-in server's origin, which makes a photo's path a whole URL. */
    private fun origin(): String = (authRepository.session.value as? SessionState.SignedIn ?: throw NotSignedInException()).server.origin

    private companion object {
        const val PHOTO_FILE_NAME = "avatar.jpg"
        const val PHOTO_FILE_TYPE = "image/jpeg"
    }
}

internal fun ListMembers200ResponseMembersInner.toAdminMember(origin: String): AdminMember? =
    id?.let { memberId ->
        AdminMember(
            id = memberId,
            username = username,
            displayName = displayName,
            role = if (role == ListMembers200ResponseMembersInner.Role.parent) MemberRole.Parent else MemberRole.Child,
            isAdmin = isAdmin,
            state =
                when (state) {
                    ListMembers200ResponseMembersInner.State.active -> MemberState.Active
                    ListMembers200ResponseMembersInner.State.setupMinusPending -> MemberState.SetupPending
                    ListMembers200ResponseMembersInner.State.disabled -> MemberState.Disabled
                    ListMembers200ResponseMembersInner.State.removed -> MemberState.Removed
                },
            colour = customColour ?: colour.value,
            avatarUrl = avatarUrl?.let { origin + it },
            birthday = birthday?.toBirthday(),
        )
    }

internal fun UpdateOwnProfile200Response.toMemberProfile(origin: String): MemberProfile =
    MemberProfile(
        member =
            AdminMember(
                id = checkNotNull(id) { "The member's profile has no id" },
                username = username,
                displayName = displayName,
                role = if (role == UpdateOwnProfile200Response.Role.parent) MemberRole.Parent else MemberRole.Child,
                isAdmin = isAdmin,
                state =
                    when (state) {
                        UpdateOwnProfile200Response.State.active -> MemberState.Active
                        UpdateOwnProfile200Response.State.setupMinusPending -> MemberState.SetupPending
                        UpdateOwnProfile200Response.State.disabled -> MemberState.Disabled
                        UpdateOwnProfile200Response.State.removed -> MemberState.Removed
                    },
                colour = customColour ?: colour.value,
                avatarUrl = avatarUrl?.let { origin + it },
                birthday = birthday?.toBirthday(),
            ),
        email = email,
    )

private fun ListMembers200ResponseMembersInnerBirthday.toBirthday() = Birthday(day = day, month = month, year = year?.toInt())

private fun ListInvitations200ResponseInvitationsInner.toInvitation() =
    Invitation(
        id = id,
        role = if (role == ListInvitations200ResponseInvitationsInner.Role.parent) MemberRole.Parent else MemberRole.Child,
        createdBy = createdBy,
        createdAt = createdAt,
        expiresAt = expiresAt,
        email = email,
        language = language?.value,
        emailedAt = emailedAt,
    )

private fun CreateInvitation201ResponseInvitation.toInvitation() =
    Invitation(
        id = id,
        role = if (role == CreateInvitation201ResponseInvitation.Role.parent) MemberRole.Parent else MemberRole.Child,
        createdBy = createdBy,
        createdAt = createdAt,
        expiresAt = expiresAt,
        email = email,
        language = language?.value,
        emailedAt = emailedAt,
    )

private fun CreateInvitation201Response.toIssuedInvitation(): IssuedInvitation {
    val invitation = invitation.toInvitation()
    return IssuedInvitation(
        invitation = invitation,
        link = IssuedLink(url = url, expiresAt = invitation.expiresAt),
        email =
            when (val status = email.actualInstance) {
                is CreateInvitation201ResponseEmailOneOf -> {
                    InvitationEmail.None
                }

                is CreateInvitation201ResponseEmailOneOf1 -> {
                    InvitationEmail.Sent
                }

                is CreateInvitation201ResponseEmailOneOf2 -> {
                    InvitationEmail.NotSet
                }

                is CreateInvitation201ResponseEmailOneOf3 -> {
                    InvitationEmail.Failed(
                        when (status.reason) {
                            CreateInvitation201ResponseEmailOneOf3.Reason.connectionMinusFailed -> EmailFailure.ConnectionFailed
                            CreateInvitation201ResponseEmailOneOf3.Reason.authenticationMinusFailed -> EmailFailure.AuthenticationFailed
                            CreateInvitation201ResponseEmailOneOf3.Reason.rejected -> EmailFailure.Rejected
                        },
                    )
                }

                else -> {
                    InvitationEmail.None
                }
            },
    )
}

private fun AddMember201ResponseSetupLink.toIssuedLink() = IssuedLink(url = url, expiresAt = expiresAt)

private fun modulePermission(value: String): ModulePermission =
    when (value) {
        "edit" -> ModulePermission.Edit
        "view" -> ModulePermission.View
        else -> ModulePermission.None
    }

private fun GetMemberPermissions200ResponsePermissionsInner.toMemberPermission() =
    MemberPermission(
        moduleKey = key,
        permission = modulePermission(permission.value),
        roleDefault = modulePermission(roleDefault.value),
        overridden = overridden,
    )

private fun SetMemberPermissions200ResponsePermissionsInner.toMemberPermission(): MemberPermission? =
    key?.let {
        MemberPermission(
            moduleKey = it,
            permission = modulePermission(permission.value),
            roleDefault = modulePermission(roleDefault.value),
            overridden = overridden,
        )
    }

private fun ListModules200ResponseModulesInner.toModuleSwitch(): ModuleSwitch? =
    key?.let {
        ModuleSwitch(
            key = it,
            on = on,
            requires = requires.filterNotNull(),
            permission = modulePermission(permission.value),
        )
    }

private fun SwitchModule200Response.toModuleSwitch(switchedKey: String) =
    ModuleSwitch(
        key = key ?: switchedKey,
        on = on,
        requires = requires,
        permission = modulePermission(permission.value),
    )
