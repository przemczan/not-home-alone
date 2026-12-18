package com.nothomealone.admin

import com.nothomealone.admin.data.AdminMember
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SignedInMember
import com.nothomealone.members.MemberState
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class MemberAccessTest {
    private val anna = SignedInMember("anna", "Anna", isAdmin = true, role = MemberRole.Parent)
    private val annaNeedingSecondStep = anna.copy(secondFactorEnrolmentRequired = true)
    private val annaNeedingRecoveryCodes = anna.copy(recoveryCodesRequired = true)
    private val tomek = SignedInMember("tomek", "Tomek", isAdmin = false, role = MemberRole.Parent)
    private val jan = SignedInMember("jan", "Jan", isAdmin = false, role = MemberRole.Child)

    private fun member(
        id: String,
        role: MemberRole,
        isAdmin: Boolean = false,
    ) = AdminMember(
        id = id,
        username = id,
        displayName = id,
        role = role,
        isAdmin = isAdmin,
        state = MemberState.Active,
        colour = "teal",
        avatarUrl = null,
        birthday = null,
    )

    private val annaRow = member("anna", MemberRole.Parent, isAdmin = true)
    private val tomekRow = member("tomek", MemberRole.Parent)
    private val ewaRow = member("ewa", MemberRole.Parent, isAdmin = true)
    private val janRow = member("jan", MemberRole.Child)
    private val olaRow = member("ola", MemberRole.Child)

    private val allTabs = listOf(MemberTab.Profile, MemberTab.Permissions, MemberTab.SignIn, MemberTab.Access)

    @Test
    fun anAdminActsAsOneOnlyWithBothSecondStepsDone() {
        assertTrue(actsAsAdmin(anna))
        assertFalse(actsAsAdmin(annaNeedingSecondStep))
        assertFalse(actsAsAdmin(annaNeedingRecoveryCodes))
        assertFalse(actsAsAdmin(tomek))
    }

    @Test
    fun anAdminManagesEveryoneButThemselves() {
        assertEquals(allTabs, memberTabs(anna, tomekRow))
        assertEquals(allTabs, memberTabs(anna, janRow))
        assertEquals(allTabs, memberTabs(anna, ewaRow))
        assertTrue(mayManage(anna, ewaRow))
        assertTrue(mayMarkAdmin(anna, ewaRow))
    }

    @Test
    fun anAdminOnTheirOwnRowSeesAccessOnlyToStopBeingAdmin() {
        assertEquals(listOf(MemberTab.Access), memberTabs(anna, annaRow))
        assertFalse(mayManage(anna, annaRow))
        assertTrue(mayManageProfile(anna, annaRow))
        assertTrue(mayMarkAdmin(anna, annaRow))
    }

    @Test
    fun anAdminMarksOnlyParentsAsAdmin() {
        assertFalse(mayMarkAdmin(anna, janRow))
    }

    @Test
    fun aParentManagesAChildInEveryTab() {
        assertEquals(allTabs, memberTabs(tomek, janRow))
        assertTrue(mayManageProfile(tomek, janRow))
        assertFalse(mayMarkAdmin(tomek, janRow))
    }

    @Test
    fun aParentHasNothingToChangeForAnotherParent() {
        assertEquals(emptyList(), memberTabs(tomek, annaRow))
        assertFalse(mayManage(tomek, annaRow))
        assertFalse(mayManageProfile(tomek, annaRow))
    }

    @Test
    fun aParentOnTheirOwnRowIsSentToTheirAccount() {
        assertEquals(emptyList(), memberTabs(tomek, tomekRow))
        assertTrue(mayManageProfile(tomek, tomekRow))
    }

    @Test
    fun anAdminStillNeedingASecondStepActsAsAParent() {
        assertEquals(allTabs, memberTabs(annaNeedingSecondStep, janRow))
        assertEquals(emptyList(), memberTabs(annaNeedingSecondStep, tomekRow))
        assertEquals(emptyList(), memberTabs(annaNeedingSecondStep, annaRow))
        assertFalse(mayInvite(annaNeedingSecondStep))
    }

    @Test
    fun aChildManagesNobody() {
        assertEquals(emptyList(), memberTabs(jan, olaRow))
        assertEquals(emptyList(), memberTabs(jan, annaRow))
        assertEquals(emptyList(), memberTabs(jan, janRow))
        assertTrue(mayManageProfile(jan, janRow))
        assertFalse(mayManageProfile(jan, olaRow))
    }

    @Test
    fun theFamilyGroupFollowsTheViewer() {
        assertEquals(
            listOf(FamilyRow.Members, FamilyRow.Family, FamilyRow.Modules, FamilyRow.Backups, FamilyRow.Updates, FamilyRow.MoreOnWeb),
            familyRows(anna),
        )
        assertEquals(listOf(FamilyRow.Members), familyRows(annaNeedingSecondStep))
        assertEquals(listOf(FamilyRow.Members), familyRows(annaNeedingRecoveryCodes))
        assertEquals(listOf(FamilyRow.Members), familyRows(tomek))
        assertEquals(emptyList(), familyRows(jan))
    }

    @Test
    fun addMemberOffersAnAdminBothWaysAndAParentAChildsAccountOnly() {
        assertEquals(AddMemberChoices(invite = true, createRoles = listOf(MemberRole.Child, MemberRole.Parent)), addMemberChoices(anna))
        assertEquals(AddMemberChoices(invite = false, createRoles = listOf(MemberRole.Child)), addMemberChoices(tomek))
        assertEquals(AddMemberChoices(invite = false, createRoles = listOf(MemberRole.Child)), addMemberChoices(annaNeedingSecondStep))
        assertEquals(AddMemberChoices.none, addMemberChoices(jan))
        assertFalse(addMemberChoices(jan).any)
    }

    @Test
    fun aViewerWithNoRoleKnownManagesNobody() {
        val unknown = SignedInMember("x", "X", isAdmin = true, role = null)
        assertEquals(emptyList(), memberTabs(unknown, janRow))
        assertEquals(emptyList(), familyRows(unknown))
    }
}
