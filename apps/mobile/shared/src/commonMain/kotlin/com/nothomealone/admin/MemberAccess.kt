package com.nothomealone.admin

import com.nothomealone.admin.data.AdminMember
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SignedInMember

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

/** The tabs of a member's page (design 14.4), in the web's order. */
enum class MemberTab { Profile, Permissions, SignIn, Access }

/**
 * The tabs [viewer] sees on [member]'s page, in their order: each with a section the viewer may act in, as the
 * web's `memberSections` and `tabsFor`. Empty, the page says what there is instead: the viewer's own account
 * pages, or that there's nothing they can change.
 */
fun memberTabs(
    viewer: SignedInMember,
    member: AdminMember,
): List<MemberTab> {
    val manages = mayManage(viewer, member)
    return buildList {
        // The member's own profile, with their email and language, is on Account › Profile.
        if (viewer.id != member.id && mayManageProfile(viewer, member)) add(MemberTab.Profile)
        if (manages) add(MemberTab.Permissions)
        if (manages) add(MemberTab.SignIn)
        if (manages || mayMarkAdmin(viewer, member)) add(MemberTab.Access)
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

/** The rows of Settings' Family group (designs 5.1 and 5.8), in their order. */
enum class FamilyRow { Members, Family, Modules, Backups, Updates, MoreOnWeb }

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
