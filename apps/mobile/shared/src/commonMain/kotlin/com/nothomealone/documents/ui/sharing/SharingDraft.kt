package com.nothomealone.documents.ui.sharing

import com.nothomealone.documents.data.DocumentPeople
import com.nothomealone.documents.data.DocumentPerson
import com.nothomealone.documents.data.DocumentSharing
import com.nothomealone.documents.data.DocumentSummary
import kotlinx.serialization.Serializable

/** Who is to see a document, as picked in its panel; [picked] waits while another [sharing] is looked at. */
@Serializable
internal data class SharingDraft(
    val sharing: DocumentSharing,
    val picked: List<String>,
) {
    /** What is sent: the members picked, only with [DocumentSharing.Chosen]. */
    val chosenMemberIds: List<String> get() = if (sharing == DocumentSharing.Chosen) picked else emptyList()

    val nobodyPicked: Boolean get() = sharing == DocumentSharing.Chosen && picked.isEmpty()

    fun toggled(memberId: String): SharingDraft = copy(picked = if (memberId in picked) picked - memberId else picked + memberId)

    /** Whether [document] is shared so already. */
    fun isAsSaved(document: DocumentSummary): Boolean =
        sharing == document.sharing && chosenMemberIds.toSet() == document.chosenMemberIds.toSet()

    /** Who can be picked: everyone but the owner, who always sees it, and those picked who can't open Documents now. */
    fun offered(
        document: DocumentSummary,
        people: DocumentPeople,
    ): List<DocumentPerson> =
        people.withPicked(
            offered = people.everyone.filter { it.id != document.ownerId },
            pickedIds = (document.chosenMemberIds + picked).distinct(),
        )

    /** Who wouldn't see [document] any more; nobody while it can't be saved so. */
    fun losingSight(
        document: DocumentSummary,
        people: DocumentPeople,
    ): List<DocumentPerson> = if (nobodyPicked) emptyList() else people.losingSight(document, sharing, chosenMemberIds)
}

internal fun sharingDraftOf(
    document: DocumentSummary,
    startsOn: DocumentSharing = document.sharing,
) = SharingDraft(startsOn, document.chosenMemberIds)
