package com.nothomealone.documents.ui

import com.nothomealone.documents.data.DocumentActions
import com.nothomealone.documents.data.DocumentCategory
import com.nothomealone.documents.data.DocumentMember
import com.nothomealone.documents.data.DocumentPeople
import com.nothomealone.documents.data.DocumentSharing
import com.nothomealone.documents.data.DocumentSummary
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.data.ReminderChoice
import com.nothomealone.documents.ui.reminders.remindersDraftOf
import com.nothomealone.documents.ui.sharing.sharingDraftOf
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.time.Instant

/** What may be picked in "Who sees it" and "Reminders", and what is sent. */
class DocumentPicksTest {
    private val members =
        listOf("anna", "tomek", "ola", "marek").associateWith { id ->
            Member(id, id, "teal", null, if (id == "marek") MemberState.Removed else MemberState.Active)
        }
    private val people = DocumentPeople(members, listOf("anna", "tomek").map { DocumentMember(it, it) }, ownId = "anna")

    @Test
    fun aChoiceNeedsSomeoneAndIsKeptWhileAnotherIsLookedAt() {
        val document = summary(DocumentSharing.Chosen, chosen = listOf("tomek"))
        val draft = sharingDraftOf(document)
        assertTrue(draft.isAsSaved(document))

        val nobody = draft.toggled("tomek")
        assertTrue(nobody.nobodyPicked)
        assertEquals(emptyList(), nobody.losingSight(document, people))

        val family = draft.copy(sharing = DocumentSharing.Family)
        assertEquals(emptyList(), family.chosenMemberIds)
        assertFalse(family.isAsSaved(document))
        assertEquals(draft, family.copy(sharing = DocumentSharing.Chosen))
    }

    @Test
    fun oneChosenWhoCannotOpenDocumentsNowIsStillOffered() {
        val document = summary(DocumentSharing.Chosen, chosen = listOf("ola"))

        assertEquals(listOf("tomek", "ola"), sharingDraftOf(document).offered(document, people).map { it.id })
    }

    @Test
    fun aMemberStandingInForARemovedOwnerCanPickOrLeaveOutThemselves() {
        val document = summary(DocumentSharing.Family, owner = "marek")
        val draft = sharingDraftOf(document, startsOn = DocumentSharing.Chosen).toggled("tomek")

        assertEquals(listOf("anna", "tomek"), draft.offered(document, people).map { it.id })
        assertEquals(listOf("anna"), draft.losingSight(document, people).map { it.id })
        assertEquals(emptyList(), draft.toggled("anna").losingSight(document, people))
    }

    @Test
    fun atMostFiveRemindersArePickedAndNoneIsAllowed() {
        val five = ReminderChoice.entries.take(5)
        val full = remindersDraftOf(document(five))

        assertEquals(full, full.toggled(ReminderChoice.SixMonths))
        assertTrue(full.mayToggle(ReminderChoice.OnTheDay))
        assertEquals(emptyList(), five.fold(full) { draft, time -> draft.toggled(time) }.times)
        assertEquals(
            listOf(ReminderChoice.OneDay, ReminderChoice.OneMonth),
            remindersDraftOf(document(listOf(ReminderChoice.OneMonth))).toggled(ReminderChoice.OneDay).times,
        )
    }

    @Test
    fun onlyWhoSeesItCanBeReminded() {
        val draft = remindersDraftOf(document(emptyList(), reminded = listOf("ola")))

        assertEquals(listOf("tomek", "ola"), draft.offered(document(emptyList(), listOf("ola")), people).map { it.id })
        assertEquals(listOf("ola", "tomek"), draft.toggled("tomek").memberIds)
    }

    private fun summary(
        sharing: DocumentSharing,
        chosen: List<String> = emptyList(),
        owner: String = "anna",
    ) = DocumentSummary("d1", owner, "Car inspection", DocumentCategory.Car, null, sharing, chosen)

    private fun document(
        reminders: List<ReminderChoice>,
        reminded: List<String> = emptyList(),
    ) = FamilyDocument(
        summary = summary(DocumentSharing.Family),
        version = 1,
        updatedAt = Instant.fromEpochSeconds(0),
        updatedBy = null,
        actions = DocumentActions(edit = true, share = true, remind = true, makePrivate = true, delete = true),
        note = "",
        reminders = reminders,
        remindedMemberIds = reminded,
        files = emptyList(),
        history = emptyList(),
    )
}
