package com.nothomealone.admin.member

import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.MemberPermission
import com.nothomealone.admin.data.ModulePermission
import com.nothomealone.admin.members.MembersStates
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.MemberState
import com.nothomealone.profile.Birthday
import com.nothomealone.settings.signinmethods.data.SsoLinkItem
import kotlinx.datetime.LocalDate

/** A member's page in the Nowaks' family on 18 December 2026. */
object MemberStates {
    val today: LocalDate = LocalDate(2026, 12, 18)

    val janViewer = SignedInMember(id = "jan", displayName = "Jan", isAdmin = false, role = MemberRole.Child, colour = "green")

    /** Ola as the design draws her, who turns 9 in a week. */
    val ola = MembersStates.ola.copy(birthday = Birthday(day = 26, month = 12, year = 2017))
    val disabledJan = MembersStates.jan.copy(state = MemberState.Disabled, birthday = Birthday(day = 9, month = 1))

    /** What is usual for a Child: Ola looks at the calendar, tasks and rewards, and changes the rest. */
    private val childsPermissions =
        MembersStates.permissions.map {
            val usual = if (it.moduleKey in setOf("calendar", "tasks", "rewards")) ModulePermission.View else ModulePermission.Edit
            it.copy(permission = usual, roleDefault = usual, overridden = false)
        }

    /** [member]'s page as [viewer] sees it, all of it loaded. */
    fun state(
        viewer: SignedInMember = MembersStates.annaViewer,
        member: AdminMember = MembersStates.tomekWithBirthday,
        permissions: List<MemberPermission> = if (member.role == MemberRole.Child) childsPermissions else MembersStates.permissions,
        ssoLinks: List<SsoLinkItem> = MembersStates.ssoLinks,
    ) = MemberUiState(
        viewer = viewer,
        member = MembersStates.content(member),
        permissions = MembersStates.content(permissions),
        ssoLinks = MembersStates.content(ssoLinks),
    )

    /** Ola's page as Anna sees it, with no linked sign-in. */
    fun olasPage() = state(member = ola, ssoLinks = emptyList())

    /** The member isn't in the family. */
    fun notFound(viewer: SignedInMember = MembersStates.annaViewer) =
        MemberUiState(viewer = viewer, member = LoadState.Content(null, MembersStates.loadedAt))
}
