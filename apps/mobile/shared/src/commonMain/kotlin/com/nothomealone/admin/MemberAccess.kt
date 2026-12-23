package com.nothomealone.admin

import com.nothomealone.admin.data.AdminMember
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SignedInMember
import com.nothomealone.members.MemberState

/*
 * The web's rules of who manages whom (apps/web/src/surfaces/members/permissions.ts, member-sections.tsx and
 * shell/acts-as-admin.ts), which are the server's own (apps/server/src/modules/accounts/domain/member.ts), so a
 * screen offers only what the server would allow. The server still checks every call.
 */

/**
 * Whether [viewer] may act as an admin: marked admin, with a second step and their recovery codes saved. An
 * admin still needing either acts as a Parent until they finish it on Sign-in methods (design 13.9).
 */
fun actsAsAdmin(viewer: SignedInMember): Boolean =
    viewer.isAdmin &&
        !viewer.secondFactorEnrolmentRequired &&
        !viewer.recoveryCodesRequired

/**
 * A Parent manages a Child, an admin anyone else; never themselves, whose own account stays on the Account
 * screens. Covers the permissions, the set-up link, the one-time password, linked sign-ins, sessions, disabling
 * and removing.
 */
fun mayManage(
    viewer: SignedInMember,
    member: AdminMember,
): Boolean {
    if (viewer.role != MemberRole.Parent || viewer.id == member.id) return false
    return member.role == MemberRole.Child || actsAsAdmin(viewer)
}

/** The member changes their own profile; a Parent a Child's, an admin anyone's, as [mayManage] says. */
fun mayManageProfile(
    viewer: SignedInMember,
    member: AdminMember,
): Boolean = viewer.id == member.id || mayManage(viewer, member)

/** An admin marks or unmarks a Parent as admin, themselves too. */
fun mayMarkAdmin(
    viewer: SignedInMember,
    member: AdminMember,
): Boolean = viewer.role == MemberRole.Parent && actsAsAdmin(viewer) && member.role == MemberRole.Parent

/** Only an admin invites, and sees the invitations. */
fun mayInvite(viewer: SignedInMember): Boolean = viewer.role == MemberRole.Parent && actsAsAdmin(viewer)

/** What a member's page holds for whoever may act on it; [Access] is in its options: admin rights, disabling and removing. */
enum class MemberSection { Profile, Permissions, SignIn, Access }

/**
 * The sections [viewer] may act in on [member]'s page, in their order, as the web's `memberSections` and `tabsFor`.
 * Empty, the page says what there is instead: the viewer's own account pages, or that there's nothing they can change.
 */
fun memberSections(
    viewer: SignedInMember,
    member: AdminMember,
): List<MemberSection> {
    val manages = mayManage(viewer, member)
    return buildList {
        // The member's own profile, with their email and language, is in Settings.
        if (viewer.id != member.id && mayManageProfile(viewer, member)) add(MemberSection.Profile)
        if (manages) add(MemberSection.Permissions)
        if (manages) add(MemberSection.SignIn)
        if (manages || mayMarkAdmin(viewer, member)) add(MemberSection.Access)
    }
}

/** What "Add member" offers [viewer] (design 14.2); [none] for a Child. */
data class AddMemberChoices(
    /** "Invite with a link", an admin's only. */
    val invite: Boolean,
    /** The roles "Create the account" may give; empty when it isn't offered. */
    val createRoles: List<MemberRole>,
) {
    val any: Boolean get() = invite || createRoles.isNotEmpty()

    companion object {
        val none = AddMemberChoices(invite = false, createRoles = emptyList())
    }
}

/** An admin adds anyone either way; a Parent who isn't one creates a Child's account only. */
fun addMemberChoices(viewer: SignedInMember): AddMemberChoices =
    when {
        mayInvite(viewer) -> AddMemberChoices(invite = true, createRoles = listOf(MemberRole.Child, MemberRole.Parent))
        viewer.role == MemberRole.Parent -> AddMemberChoices(invite = false, createRoles = listOf(MemberRole.Child))
        else -> AddMemberChoices.none
    }

/** The rows of Settings' Family group, in their order. */
enum class FamilyRow { Members, Family, Backups, Updates, MoreOnWeb }

/**
 * The Family group [viewer] sees: everything to an admin who acts as one; Members only to a Parent, or an admin
 * still needing a second step; nothing to a Child.
 */
fun familyRows(viewer: SignedInMember): List<FamilyRow> =
    when {
        mayInvite(viewer) -> FamilyRow.entries
        viewer.role == MemberRole.Parent -> listOf(FamilyRow.Members)
        else -> emptyList()
    }

/** The admin [viewer] can ask for what only admins may do; null while none is known among [members]. */
fun adminToAsk(
    viewer: SignedInMember,
    members: List<AdminMember>,
): AdminMember? = members.firstOrNull { it.isAdmin && it.state == MemberState.Active && it.id != viewer.id }
