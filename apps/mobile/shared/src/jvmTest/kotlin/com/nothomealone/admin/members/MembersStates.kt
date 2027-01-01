package com.nothomealone.admin.members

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
import com.nothomealone.members.SamplePerson
import com.nothomealone.profile.Birthday
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.signinmethods.data.SsoLinkItem
import com.nothomealone.settings.signinmethods.data.SsoProviderKind
import com.nothomealone.shell.confirm.RecentSignInResult
import io.ktor.http.Headers
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Instant

/** The Nowaks on 18 December 2026 in Warsaw. */
object MembersStates {
    val timeZone: TimeZone = TimeZone.of("Europe/Warsaw")
    internal val clock = PhoneClock(timeZone, today = LocalDate(2026, 12, 18))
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

    val anna = member("anna", "Anna", MemberRole.Parent, SamplePerson.Anna.colour, isAdmin = true)
    val tomek = member("tomek", "Tomek", MemberRole.Parent, SamplePerson.Tomek.colour)
    val jan = member("jan", "Jan", MemberRole.Child, SamplePerson.Jan.colour)
    val ola = member("ola", "Ola", MemberRole.Child, SamplePerson.Ola.colour)
    val ewa = member("ewa", "Grandma Ewa", MemberRole.Parent, SamplePerson.Ewa.colour, state = MemberState.SetupPending)
    val kuba = member("kuba", "Kuba", MemberRole.Child, SamplePerson.Kuba.colour, state = MemberState.Disabled)
    val gone = member("gone", "Piotr", MemberRole.Parent, "red", state = MemberState.Removed)

    /** So many that Parents and Children have sections of their own. */
    val family = listOf(anna, tomek, jan, ola, ewa, kuba)

    /** As few as one section holds. */
    val few = listOf(anna, tomek, ola, jan, ewa)

    /** 23 members, whose sections fold. */
    val many =
        family +
            List(
                7,
            ) { member("parent-$it", listOf("Marek", "Zofia Nowak-Wiśniewska, Grandma", "Adam")[it % 3], MemberRole.Parent, "teal") } +
            List(10) { member("child-$it", listOf("Hania", "Staś", "Maja", "Leon")[it % 4], MemberRole.Child, "pink") }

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
    val setupLink = IssuedLink(url = "https://home.nowak.family/set-up#c5Kd91ZbTq7nYw3e", expiresAt = Instant.parse("2026-12-19T08:41:00Z"))
    val issuedToEwa = IssuedInvitation(invitation = toEwa, link = link, email = InvitationEmail.Sent)

    /** Tomek's permissions as the permissions screen shows them: Calendar set to View, apart from a Parent's Edit. */
    val permissions =
        listOf("shopping-list", "calendar", "chat", "tasks", "rewards", "notes").map { key ->
            val permission = if (key == "calendar") ModulePermission.View else ModulePermission.Edit
            MemberPermission(key, permission, roleDefault = ModulePermission.Edit, overridden = permission != ModulePermission.Edit)
        }

    val googleLink =
        SsoLinkItem(
            id = "link-google",
            providerId = "google",
            providerKind = SsoProviderKind.Google,
            providerName = "Google",
            providerEnabled = true,
            email = "tomek.nowak@gmail.com",
            createdAt = Instant.parse("2026-03-02T18:00:00Z"),
            lastUsedAt = Instant.parse("2026-12-17T07:30:00Z"),
        )
    val ssoLinks = listOf(googleLink)

    /** Tomek with the birthday the member's header shows. */
    val tomekWithBirthday = tomek.copy(birthday = Birthday(day = 12, month = 3, year = 1984))

    fun <T> content(data: T): LoadState<T> = LoadState.Content(data, loadedAt)

    /** Members as [viewer] sees it with [members] and, for an admin, [invitations]. */
    fun state(
        viewer: SignedInMember = annaViewer,
        members: LoadState<List<AdminMember>> = content(few),
        invitations: LoadState<List<Invitation>> = content(MembersStates.invitations),
    ) = MembersUiState(
        viewerId = viewer.id,
        addChoices = addMemberChoices(viewer),
        mayOpenFamily = mayInvite(viewer),
        familyName = "Nowakowie",
        members = members,
        invitations = if (mayInvite(viewer)) invitations else null,
        familyLanguage = "en",
    )

    fun addForm(
        viewer: SignedInMember = annaViewer,
        way: AddWay = if (mayInvite(viewer)) AddWay.Invite else AddWay.Create,
    ): AddMemberForm {
        val choices = addMemberChoices(viewer)
        return AddMemberForm(choices = choices, way = way, createRole = choices.createRoles.first())
    }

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

    /** While given and not complete, a one-time password is being set. */
    var settingPassword: CompletableDeferred<Unit>? = null

    /** Holds a family save until it completes. */
    var savingFamily: CompletableDeferred<Unit>? = null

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

    /** Each member's permissions, by member id; a member not here has [MembersStates.permissions]. */
    val permissionsStates = mutableMapOf<String, MutableStateFlow<LoadState<List<MemberPermission>>>>()
    var ssoLinks: List<SsoLinkItem> = MembersStates.ssoLinks
    var sessionsEnded: Int = 2

    /** A member saved with "Save changes" or a photo, as the repository puts it in the family's list too. */
    private fun changed(member: AdminMember) {
        val members = (membersState.value as LoadState.Content).data
        membersState.value = MembersStates.content(members.map { if (it.id == member.id) member else it })
    }

    private fun memberOf(memberId: String): AdminMember = (membersState.value as LoadState.Content).data.first { it.id == memberId }

    override suspend fun changeMemberProfile(
        memberId: String,
        change: MemberProfileChange,
    ): AdminMember {
        calls += "profile $memberId $change"
        failure?.let { throw it }
        val member = memberOf(memberId)
        val saved =
            member.copy(
                displayName = change.displayName ?: member.displayName,
                username = change.username ?: member.username,
                colour = change.colour ?: member.colour,
                birthday = if (change.birthday != null) change.birthday.value else member.birthday,
            )
        changed(saved)
        return saved
    }

    override suspend fun setMemberPhoto(
        memberId: String,
        jpeg: ByteArray,
    ): AdminMember {
        calls += "photo $memberId"
        failure?.let { throw it }
        val saved = memberOf(memberId).copy(avatarUrl = "https://home.example/avatars/$memberId.jpg")
        changed(saved)
        return saved
    }

    override suspend fun removeMemberPhoto(memberId: String): AdminMember {
        calls += "remove photo $memberId"
        failure?.let { throw it }
        val saved = memberOf(memberId).copy(avatarUrl = null)
        changed(saved)
        return saved
    }

    private fun permissionsOf(memberId: String) =
        permissionsStates.getOrPut(memberId) { MutableStateFlow(MembersStates.content(MembersStates.permissions)) }

    override fun memberPermissions(memberId: String): Flow<LoadState<List<MemberPermission>>> = permissionsOf(memberId)

    override suspend fun refreshMemberPermissions(memberId: String) {
        calls += "refresh permissions $memberId"
    }

    override suspend fun setMemberPermissions(
        memberId: String,
        changes: Map<String, ModulePermission>,
    ): RecentSignInResult<List<MemberPermission>> {
        val state = permissionsOf(memberId)
        val saved =
            (state.value as LoadState.Content).data.map { permission ->
                val picked = changes[permission.moduleKey] ?: return@map permission
                permission.copy(permission = picked, overridden = picked != permission.roleDefault)
            }
        return guarded("permissions $memberId $changes", saved).also { result ->
            if (result is RecentSignInResult.Done) state.value = MembersStates.content(saved)
        }
    }

    override suspend fun issueSetupLink(memberId: String) = guarded("setup link $memberId", MembersStates.link)

    override suspend fun setOneTimePassword(
        memberId: String,
        password: String,
    ): RecentSignInResult<Unit> {
        settingPassword?.await()
        return guarded("one-time password $memberId $password", Unit)
    }

    override fun memberSsoLinks(memberId: String): Flow<LoadState<List<SsoLinkItem>>> = MutableStateFlow(MembersStates.content(ssoLinks))

    override suspend fun refreshMemberSsoLinks(memberId: String) {
        calls += "refresh sso links $memberId"
    }

    override suspend fun unlinkMemberSso(
        memberId: String,
        linkId: String,
    ) = guarded("unlink $memberId $linkId", Unit)

    override suspend fun setMemberAdmin(
        memberId: String,
        isAdmin: Boolean,
    ): RecentSignInResult<AdminMember> {
        val saved = memberOf(memberId).copy(isAdmin = isAdmin)
        return guarded("admin $memberId $isAdmin", saved).also { if (it is RecentSignInResult.Done) changed(saved) }
    }

    override suspend fun setMemberDisabled(
        memberId: String,
        disabled: Boolean,
    ): RecentSignInResult<AdminMember> {
        val saved = memberOf(memberId).copy(state = if (disabled) MemberState.Disabled else MemberState.Active)
        return guarded("disabled $memberId $disabled", saved).also { if (it is RecentSignInResult.Done) changed(saved) }
    }

    override suspend fun endMemberSessions(memberId: String) = guarded("end sessions $memberId", sessionsEnded)

    override suspend fun removeMember(memberId: String): RecentSignInResult<Unit> =
        guarded("remove $memberId", Unit).also { result ->
            if (result is RecentSignInResult.Done) changed(memberOf(memberId).copy(state = MemberState.Removed))
        }

    override val familySettings: Flow<LoadState<FamilySettings>> = familyState

    override suspend fun refreshFamilySettings() {
        calls += "refresh family"
    }

    /** Saved, the settings are the new ones, as the repository puts them in its cache. */
    override suspend fun changeFamilySettings(settings: FamilySettings): RecentSignInResult<FamilySettings> {
        savingFamily?.await()
        return guarded("family $settings", settings).also { result ->
            if (result is RecentSignInResult.Done) familyState.value = MembersStates.content(settings)
        }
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
