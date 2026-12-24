package com.nothomealone.documents.data

import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class DocumentPeopleTest {
    private val members =
        listOf("anna", "tomek", "ola", "marek").associateWith { id ->
            Member(id, id, "teal", null, if (id == "marek") MemberState.Removed else MemberState.Active)
        }
    private val people = DocumentPeople(members, listOf("anna", "tomek").map { DocumentMember(it, it) }, ownId = "anna")

    @Test
    fun whoSeesADocumentIsItsOwnerThenThoseItIsSharedWithWhoCanOpenDocuments() {
        assertEquals(listOf("anna"), seers(DocumentSharing.Private))
        assertEquals(listOf("anna", "tomek"), seers(DocumentSharing.Family))
        assertEquals(listOf("anna", "tomek"), seers(DocumentSharing.Chosen, chosen = listOf("ola", "tomek")))
    }

    @Test
    fun aRemovedOwnerSeesItNoMore() {
        assertTrue(people.person("marek").removed)
        assertEquals(listOf("anna", "tomek"), seers(DocumentSharing.Family, owner = "marek"))
    }

    @Test
    fun thoseWhoWouldLoseSightOfItAreNamedBeforeItIsSaved() {
        val shared = document(DocumentSharing.Family)

        assertEquals(listOf("tomek"), people.losingSight(shared, DocumentSharing.Private, emptyList()).map { it.id })
        assertEquals(emptyList(), people.losingSight(shared, DocumentSharing.Chosen, listOf("tomek")))
    }

    @Test
    fun aPickedMemberWithoutAccessStaysAmongThoseToPickFrom() {
        val offered = people.withPicked(people.everyone, listOf("tomek", "ola"))

        assertEquals(listOf("anna" to true, "tomek" to true, "ola" to false), offered.map { it.id to it.hasAccess })
    }

    private fun seers(
        sharing: DocumentSharing,
        owner: String = "anna",
        chosen: List<String> = emptyList(),
    ) = people.seers(owner, sharing, chosen).map { it.id }

    private fun document(sharing: DocumentSharing) =
        DocumentSummary("d1", "anna", "Car inspection", DocumentCategory.Car, null, sharing, emptyList())
}
