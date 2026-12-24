package com.nothomealone.documents.ui.reminders

import com.nothomealone.documents.data.DocumentPeople
import com.nothomealone.documents.data.DocumentPerson
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.data.MAX_REMINDER_CHOICES
import com.nothomealone.documents.data.ReminderChoice
import kotlinx.serialization.Serializable

/** When a document is to remind and whom besides its owner, as picked in its panel; none at all is allowed. */
@Serializable
internal data class RemindersDraft(
    val times: List<ReminderChoice>,
    val memberIds: List<String>,
) {
    /** Whether a tap on [time] does something: enough may be picked already. */
    fun mayToggle(time: ReminderChoice): Boolean = time in times || times.size < MAX_REMINDER_CHOICES

    fun toggled(time: ReminderChoice): RemindersDraft =
        when {
            !mayToggle(time) -> this
            time in times -> copy(times = times - time)
            else -> copy(times = (times + time).sorted())
        }

    fun toggled(memberId: String): RemindersDraft =
        copy(memberIds = if (memberId in memberIds) memberIds - memberId else memberIds + memberId)

    /** Who can be picked: those who see [document] but its owner, and those picked who can't open Documents now. */
    fun offered(
        document: FamilyDocument,
        people: DocumentPeople,
    ): List<DocumentPerson> =
        people.withPicked(
            offered = people.seers(document.summary).filter { it.id != document.summary.ownerId },
            pickedIds = (document.remindedMemberIds + memberIds).distinct(),
        )
}

internal fun remindersDraftOf(document: FamilyDocument) = RemindersDraft(document.reminders, document.remindedMemberIds)
