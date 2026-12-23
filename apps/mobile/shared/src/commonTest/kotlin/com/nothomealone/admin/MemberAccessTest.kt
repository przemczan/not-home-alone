package com.nothomealone.admin

import com.nothomealone.admin.data.AdminMember
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SignedInMember
import com.nothomealone.members.MemberState
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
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

    private val allSections = listOf(MemberSection.Profile, MemberSection.Permissions, MemberSection.SignIn, MemberSection.Access)

    @Test
    fun anAdminActsAsOneOnlyWithBothSecondStepsDone() {
        assertTrue(actsAsAdmin(anna))
        assertFalse(actsAsAdmin(annaNeedingSecondStep))
        assertFalse(actsAsAdmin(annaNeedingRecoveryCodes))
        assertFalse(actsAsAdmin(tomek))
    }

    @Test
    fun anAdminManagesEveryoneButThemselves() {
        assertEquals(allSections, memberSections(anna, tomekRow))
        assertEquals(allSections, memberSections(anna, janRow))
        assertEquals(allSections, memberSections(anna, ewaRow))
        assertTrue(mayManage(anna, ewaRow))
        assertTrue(mayMarkAdmin(anna, ewaRow))
    }

    @Test
    fun anAdminOnTheirOwnRowSeesAccessOnlyToStopBeingAdmin() {
        assertEquals(listOf(MemberSection.Access), memberSections(anna, annaRow))
        assertFalse(mayManage(anna, annaRow))
        assertTrue(mayManageProfile(anna, annaRow))
        assertTrue(mayMarkAdmin(anna, annaRow))
    }

    @Test
    fun anAdminMarksOnlyParentsAsAdmin() {
        assertFalse(mayMarkAdmin(anna, janRow))
    }

    @Test
    fun aParentManagesAChildInEverySection() {
        assertEquals(allSections, memberSections(tomek, janRow))
        assertTrue(mayManageProfile(tomek, janRow))
        assertFalse(mayMarkAdmin(tomek, janRow))
    }

    @Test
    fun aParentHasNothingToChangeForAnotherParent() {
        assertEquals(emptyList(), memberSections(tomek, annaRow))
        assertFalse(mayManage(tomek, annaRow))
        assertFalse(mayManageProfile(tomek, annaRow))
    }

    @Test
    fun aParentOnTheirOwnRowIsSentToTheirAccount() {
        assertEquals(emptyList(), memberSections(tomek, tomekRow))
        assertTrue(mayManageProfile(tomek, tomekRow))
    }

    @Test
    fun anAdminStillNeedingASecondStepActsAsAParent() {
        assertEquals(allSections, memberSections(annaNeedingSecondStep, janRow))
        assertEquals(emptyList(), memberSections(annaNeedingSecondStep, tomekRow))
        assertEquals(emptyList(), memberSections(annaNeedingSecondStep, annaRow))
        assertFalse(mayInvite(annaNeedingSecondStep))
    }

    @Test
    fun aChildManagesNobody() {
        assertEquals(emptyList(), memberSections(jan, olaRow))
        assertEquals(emptyList(), memberSections(jan, annaRow))
        assertEquals(emptyList(), memberSections(jan, janRow))
        assertTrue(mayManageProfile(jan, janRow))
        assertFalse(mayManageProfile(jan, olaRow))
    }

    @Test
    fun theFamilyGroupFollowsTheViewer() {
        assertEquals(
            listOf(FamilyRow.Members, FamilyRow.Family, FamilyRow.Backups, FamilyRow.Updates, FamilyRow.MoreOnWeb),
            familyRows(anna),
        )
        assertEquals(listOf(FamilyRow.Members), familyRows(annaNeedingSecondStep))
        assertEquals(listOf(FamilyRow.Members), familyRows(annaNeedingRecoveryCodes))
        assertEquals(listOf(FamilyRow.Members), familyRows(tomek))
        assertEquals(emptyList(), familyRows(jan))
    }

    @Test
    fun theAdminToAskIsAnotherWhoCanSignIn() {
        assertEquals(annaRow, adminToAsk(tomek, listOf(tomekRow, annaRow, janRow)))
        assertNull(adminToAsk(tomek, listOf(tomekRow, annaRow.copy(state = MemberState.Disabled))))
        assertNull(adminToAsk(anna, listOf(annaRow)))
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
        assertEquals(emptyList(), memberSections(unknown, janRow))
        assertEquals(emptyList(), familyRows(unknown))
    }
}
