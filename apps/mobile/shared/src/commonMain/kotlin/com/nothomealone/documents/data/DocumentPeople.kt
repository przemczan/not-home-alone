package com.nothomealone.documents.data

import com.nothomealone.members.Member
import com.nothomealone.members.MemberState

/** A member as Documents shows them. */
data class DocumentPerson(
    val id: String,
    /** Their name, colour and photo; null for one the server no longer lists. */
    val member: Member?,
    /** The signed-in member, whom the screens call "You". */
    val isYou: Boolean,
    /** Removed from the family since. */
    val removed: Boolean,
    /** Has view or edit on Documents now; true until the server has said who does. */
    val hasAccess: Boolean,
)

/**
 * The members, as Documents names them, and who of them sees a document (docs/documents/decisions/0001).
 * [withAccess] is null until the server has said who has view or edit on Documents.
 */
data class DocumentPeople(
    private val members: Map<String, Member>,
    private val withAccess: List<DocumentMember>?,
    private val ownId: String?,
) {
    /** Whether the server has said who can open Documents. */
    val accessKnown: Boolean get() = withAccess != null

    /** Everyone with view or edit on Documents, by display name. */
    val everyone: List<DocumentPerson> get() = withAccess.orEmpty().map { person(it.id) }

    fun person(memberId: String): DocumentPerson {
        val member = members[memberId]
        return DocumentPerson(
            id = memberId,
            member = member,
            isYou = memberId == ownId,
            removed = member == null || member.state == MemberState.Removed,
            hasAccess = withAccess?.any { it.id == memberId } ?: true,
        )
    }

    /** Who sees [document] now, its owner first; one without access to Documents doesn't. */
    fun seers(document: DocumentSummary): List<DocumentPerson> = seers(document.ownerId, document.sharing, document.chosenMemberIds)

    /** Who would see a document of [ownerId] shared so. */
    fun seers(
        ownerId: String,
        sharing: DocumentSharing,
        chosenMemberIds: List<String>,
    ): List<DocumentPerson> {
        val owner = person(ownerId)
        val others =
            when (sharing) {
                DocumentSharing.Private -> emptyList()
                DocumentSharing.Family -> everyone.filter { it.id != ownerId }
                DocumentSharing.Chosen -> chosenMemberIds.map(::person).filter { it.hasAccess }
            }
        return if (owner.removed || !owner.hasAccess) others else listOf(owner) + others
    }

    /** Who sees [document] now and wouldn't once it is shared so: they are named before it is saved. */
    fun losingSight(
        document: DocumentSummary,
        sharing: DocumentSharing,
        chosenMemberIds: List<String>,
    ): List<DocumentPerson> = seers(document) - seers(document.ownerId, sharing, chosenMemberIds).toSet()

    /** The [offered] people to pick from, with those of [pickedIds] who couldn't be picked now, so none is picked unseen. */
    fun withPicked(
        offered: List<DocumentPerson>,
        pickedIds: List<String>,
    ): List<DocumentPerson> = offered + pickedIds.filter { id -> offered.none { it.id == id } }.map(::person)
}
