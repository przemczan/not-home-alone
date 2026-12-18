package com.nothomealone.admin.member

import com.nothomealone.admin.MemberTab
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.MemberPermission
import com.nothomealone.admin.data.MemberProfile
import com.nothomealone.admin.members.MembersStates
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.cache.LoadState
import com.nothomealone.settings.signinmethods.data.SsoLinkItem
import kotlinx.datetime.LocalDate

/** A member's page in the Nowaks' family on 18 December 2026, as designs 14.4–14.6, 14.12 and 14.13 show it. */
object MemberStates {
    val today: LocalDate = LocalDate(2026, 12, 18)
    const val SERVER_ORIGIN = "https://home.example"

    val janViewer = SignedInMember(id = "jan", displayName = "Jan", isAdmin = false, role = MemberRole.Child, colour = "green")

    /** [member]'s page as [viewer] sees it, on [tab], each tab's data loaded. */
    fun state(
        viewer: SignedInMember = MembersStates.annaViewer,
        member: AdminMember = MembersStates.tomekWithBirthday,
        tab: MemberTab? = null,
        permissions: List<MemberPermission> = MembersStates.permissions,
        ssoLinks: List<SsoLinkItem> = MembersStates.ssoLinks,
    ) = MemberUiState(
        viewer = viewer,
        member = MembersStates.content(member),
        chosenTab = tab,
        profile = MembersStates.content(MemberProfile(member, email = null)),
        permissions = MembersStates.content(permissions),
        ssoLinks = MembersStates.content(ssoLinks),
        serverOrigin = SERVER_ORIGIN,
    )

    /** 11.14: the member isn't in the family. */
    fun notFound(viewer: SignedInMember = MembersStates.annaViewer) =
        MemberUiState(viewer = viewer, member = LoadState.Content(null, MembersStates.loadedAt), serverOrigin = SERVER_ORIGIN)
}
