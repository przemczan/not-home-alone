package com.nothomealone.admin.members

import com.nothomealone.admin.AddMemberChoices
import com.nothomealone.admin.SettingsStates
import com.nothomealone.admin.addMemberChoices
import com.nothomealone.admin.data.AddedMember
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.AdminRepository
import com.nothomealone.admin.data.FamilySettings
import com.nothomealone.admin.data.Invitation
import com.nothomealone.admin.data.InvitationEmail
import com.nothomealone.admin.data.IssuedInvitation
import com.nothomealone.admin.data.IssuedLink
import com.nothomealone.admin.data.MemberPermission
import com.nothomealone.admin.data.MemberProfile
import com.nothomealone.admin.data.MemberProfileChange
import com.nothomealone.admin.data.ModulePermission
import com.nothomealone.admin.data.ModuleSwitch
import com.nothomealone.admin.data.NewInvitation
import com.nothomealone.admin.data.NewMember
import com.nothomealone.admin.mayInvite
import com.nothomealone.admin.modules.goingOffWith
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.MemberState
import com.nothomealone.settings.signinmethods.data.SsoLinkItem
import com.nothomealone.shell.confirm.RecentSignInResult
import io.ktor.http.Headers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.datetime.TimeZone
import kotlin.time.Instant

/** The Nowaks on 18 December 2026 in Warsaw, as designs 14.1–14.15 show them. */
object MembersStates {
    val timeZone: TimeZone = TimeZone.of("Europe/Warsaw")
    val loadedAt: Instant = Instant.parse("2026-12-18T09:00:00Z")

    private fun member(
        id: String,
        name: String,
        role: MemberRole,
        colour: String,
        isAdmin: Boolean = false,
        state: MemberState = MemberState.Active,
    ) = AdminMember(
        id = id,
        username = name.lowercase().substringAfterLast(' '),
        displayName = name,
        role = role,
        isAdmin = isAdmin,
        state = state,
        colour = colour,
        avatarUrl = null,
        birthday = null,
    )

    val anna = member("anna", "Anna", MemberRole.Parent, "teal", isAdmin = true)
    val tomek = member("tomek", "Tomek", MemberRole.Parent, "blue")
    val jan = member("jan", "Jan", MemberRole.Child, "green")
    val ola = member("ola", "Ola", MemberRole.Child, "pink")
    val ewa = member("ewa", "Grandma Ewa", MemberRole.Parent, "violet", state = MemberState.SetupPending)
    val kuba = member("kuba", "Kuba", MemberRole.Child, "orange", state = MemberState.Disabled)
    val gone = member("gone", "Piotr", MemberRole.Parent, "red", state = MemberState.Removed)

    val family = listOf(anna, tomek, jan, ola, ewa, kuba)

    val annaViewer = SignedInMember(id = "anna", displayName = "Anna", isAdmin = true, role = MemberRole.Parent, colour = "teal")
    val tomekViewer = SignedInMember(id = "tomek", displayName = "Tomek", isAdmin = false, role = MemberRole.Parent, colour = "blue")

    val toEwa =
        Invitation(
            id = "inv-ewa",
            role = MemberRole.Parent,
            createdBy = "anna",
            createdAt = Instant.parse("2026-12-18T08:00:00Z"),
            expiresAt = Instant.parse("2026-12-25T08:00:00Z"),
            email = "ewa.kowalska@gmail.com",
            language = null,
            emailedAt = Instant.parse("2026-12-18T08:00:00Z"),
        )
    val linkOnly =
        Invitation(
            id = "inv-link",
            role = MemberRole.Child,
            createdBy = "tomek",
            createdAt = Instant.parse("2026-12-18T10:00:00Z"),
            expiresAt = Instant.parse("2026-12-19T10:00:00Z"),
            email = null,
            language = null,
            emailedAt = null,
        )
    val invitations = listOf(toEwa, linkOnly)

    val link = IssuedLink(url = "https://home.nowak.family/join#q7Rk2mXv9TbW4pLs", expiresAt = Instant.parse("2026-12-25T08:00:00Z"))
    val issuedToEwa = IssuedInvitation(invitation = toEwa, link = link, email = InvitationEmail.Sent)

    fun <T> content(data: T): LoadState<T> = LoadState.Content(data, loadedAt)

    /** Members as [viewer] sees it with [members] and, for an admin, [invitations]. */
    fun state(
        viewer: SignedInMember = annaViewer,
        members: LoadState<List<AdminMember>> = content(family),
        invitations: LoadState<List<Invitation>> = content(MembersStates.invitations),
        tab: MembersTab = MembersTab.Members,
    ) = MembersUiState(
        viewerId = viewer.id,
        mayInvite = mayInvite(viewer),
        addChoices = addMemberChoices(viewer),
        members = members,
        invitations = if (mayInvite(viewer)) invitations else null,
        tab = tab,
        familyLanguage = "en",
    )

    fun addForm(
        choices: AddMemberChoices,
        way: AddWay = if (choices.invite) AddWay.Invite else AddWay.Create,
    ) = AddMemberForm(choices = choices, way = way, createRole = choices.createRoles.first())

    fun problem(type: String) = ApiProblemException(ApiProblem(type = type, title = type, status = 400), Headers.Empty)
}

/** The admin calls in memory: each write goes to [calls] and answers [answer], unless [failure] says to throw. */
class FakeAdminRepository(
    members: List<AdminMember> = MembersStates.family,
    invitations: List<Invitation> = MembersStates.invitations,
    family: FamilySettings = SettingsStates.nowaks,
    modules: List<ModuleSwitch> = SettingsStates.allOn,
) : AdminRepository {
    val calls = mutableListOf<String>()
    val membersState = MutableStateFlow<LoadState<List<AdminMember>>>(MembersStates.content(members))
    val invitationsState = MutableStateFlow<LoadState<List<Invitation>>>(MembersStates.content(invitations))
    var failure: Exception? = null

    /** How a guarded write ends; Done answers the write's own value. */
    var outcome: RecentSignInResult<Unit> = RecentSignInResult.Done(Unit)
    var issued: IssuedInvitation = MembersStates.issuedToEwa
    var added: AddedMember = AddedMember(MembersStates.jan, MembersStates.link)

    val familyState = MutableStateFlow<LoadState<FamilySettings>>(MembersStates.content(family))
    val modulesState = MutableStateFlow<LoadState<List<ModuleSwitch>>>(MembersStates.content(modules))

    override val members: Flow<LoadState<List<AdminMember>>> = membersState
    override val invitations: Flow<LoadState<List<Invitation>>> = invitationsState

    override suspend fun refreshMembers() {
        calls += "refresh members"
    }

    override suspend fun refreshInvitations() {
        calls += "refresh invitations"
    }

    private fun <T> guarded(
        call: String,
        value: T,
    ): RecentSignInResult<T> {
        calls += call
        failure?.let { throw it }
        return when (outcome) {
            is RecentSignInResult.Done -> RecentSignInResult.Done(value)
            RecentSignInResult.Cancelled -> RecentSignInResult.Cancelled
            RecentSignInResult.HandedOff -> RecentSignInResult.HandedOff
        }
    }

    override suspend fun createInvitation(invitation: NewInvitation) = guarded("invite $invitation", issued)

    override suspend fun sendInvitationEmail(invitationId: String) = guarded("send $invitationId", issued)

    override suspend fun revokeInvitation(invitationId: String) = guarded("revoke $invitationId", Unit)

    override suspend fun addMember(member: NewMember) = guarded("add $member", added)

    override fun memberProfile(memberId: String): Flow<LoadState<MemberProfile>> = TODO()

    override suspend fun refreshMemberProfile(memberId: String) = TODO()

    override suspend fun changeMemberProfile(
        memberId: String,
        change: MemberProfileChange,
    ): MemberProfile = TODO()

    override suspend fun setMemberPhoto(
        memberId: String,
        jpeg: ByteArray,
    ): MemberProfile = TODO()

    override suspend fun removeMemberPhoto(memberId: String): MemberProfile = TODO()

    override fun memberPermissions(memberId: String): Flow<LoadState<List<MemberPermission>>> = TODO()

    override suspend fun setMemberPermissions(
        memberId: String,
        changes: Map<String, ModulePermission>,
    ): RecentSignInResult<List<MemberPermission>> = TODO()

    override suspend fun issueSetupLink(memberId: String): RecentSignInResult<IssuedLink> = TODO()

    override suspend fun setOneTimePassword(
        memberId: String,
        password: String,
    ): RecentSignInResult<Unit> = TODO()

    override fun memberSsoLinks(memberId: String): Flow<LoadState<List<SsoLinkItem>>> = TODO()

    override suspend fun unlinkMemberSso(
        memberId: String,
        linkId: String,
    ): RecentSignInResult<Unit> = TODO()

    override suspend fun setMemberAdmin(
        memberId: String,
        isAdmin: Boolean,
    ): RecentSignInResult<AdminMember> = TODO()

    override suspend fun setMemberDisabled(
        memberId: String,
        disabled: Boolean,
    ): RecentSignInResult<AdminMember> = TODO()

    override suspend fun endMemberSessions(memberId: String): RecentSignInResult<Int> = TODO()

    override suspend fun removeMember(memberId: String): RecentSignInResult<Unit> = TODO()

    override val familySettings: Flow<LoadState<FamilySettings>> = familyState

    override suspend fun refreshFamilySettings() {
        calls += "refresh family"
    }

    /** Saved, the settings are the new ones, as the repository puts them in its cache. */
    override suspend fun changeFamilySettings(settings: FamilySettings): RecentSignInResult<FamilySettings> =
        guarded("family $settings", settings).also { result ->
            if (result is RecentSignInResult.Done) familyState.value = MembersStates.content(settings)
        }

    override val modules: Flow<LoadState<List<ModuleSwitch>>> = modulesState

    override suspend fun refreshModules() {
        calls += "refresh modules"
    }

    /** Switched off, those needing it go off too, as the server does (modules 0016). */
    override suspend fun switchModule(
        key: String,
        on: Boolean,
    ): RecentSignInResult<ModuleSwitch> {
        val modules = (modulesState.value as LoadState.Content).data
        val module = modules.first { it.key == key }
        val result = guarded("switch $key ${if (on) "on" else "off"}", module.copy(on = on))
        if (result is RecentSignInResult.Done) {
            val off = if (on) emptySet() else goingOffWith(key, modules).map { it.key }.toSet()
            modulesState.value =
                MembersStates.content(
                    modules.map {
                        when (it.key) {
                            key -> it.copy(on = on)
                            in off -> it.copy(on = false)
                            else -> it
                        }
                    },
                )
        }
        return result
    }
}
