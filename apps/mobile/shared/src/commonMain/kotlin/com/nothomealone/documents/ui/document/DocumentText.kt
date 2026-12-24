package com.nothomealone.documents.ui.document

import androidx.compose.runtime.Composable
import com.nothomealone.documents.data.DocumentPeople
import com.nothomealone.documents.data.DocumentSharing
import com.nothomealone.documents.data.DocumentSummary
import com.nothomealone.documents.data.DocumentsViewer
import com.nothomealone.documents.data.ExpiryState
import com.nothomealone.documents.data.expiryStateOf
import com.nothomealone.documents.ui.listed
import com.nothomealone.documents.ui.name
import com.nothomealone.documents.ui.nameOrYou
import com.nothomealone.documents.ui.timeLeftText
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_expiry_expired_on
import com.nothomealone.resources.documents_expiry_none
import com.nothomealone.resources.documents_expiry_on
import com.nothomealone.resources.documents_mobile_document_added_by
import com.nothomealone.resources.documents_mobile_document_added_by_removed
import com.nothomealone.resources.documents_mobile_document_added_by_you
import com.nothomealone.resources.documents_mobile_document_expired
import com.nothomealone.resources.documents_mobile_document_expires
import com.nothomealone.resources.documents_mobile_document_family_sees
import com.nothomealone.resources.documents_mobile_document_one_person_sees
import com.nothomealone.resources.documents_mobile_document_only_you_see
import com.nothomealone.resources.documents_mobile_document_people
import com.nothomealone.resources.documents_mobile_document_people_see
import com.nothomealone.resources.documents_sees_family
import com.nothomealone.resources.documents_sees_only_you
import com.nothomealone.text.dateText
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.ScreenStatus
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** Where the document stands on [today]; before the clock is read, only whether it has a date. */
internal fun DocumentSummary.stateOn(today: LocalDate?): ExpiryState =
    when {
        today != null -> expiryStateOf(expiresOn, today)
        expiresOn == null -> ExpiryState.NoDate
        else -> ExpiryState.Later
    }

internal val ExpiryState.isPast: Boolean get() = this == ExpiryState.Expired || this == ExpiryState.LongExpired

/** "Expires in 12 days · The family", with an expired date in red. */
@Composable
internal fun documentStatus(
    document: DocumentSummary,
    viewer: DocumentsViewer,
): ScreenStatus {
    val seenBy = seenByText(document, viewer.people)
    val date = document.expiresOn ?: return ScreenStatus("${stringResource(Res.string.documents_expiry_none)} · $seenBy")
    val state = document.stateOn(viewer.today)
    val today = viewer.today
    return when {
        state.isPast -> {
            ScreenStatus(seenBy, wrong = stringResource(Res.string.documents_mobile_document_expired, dateText(date).resolve()))
        }

        state == ExpiryState.Soon && today != null -> {
            ScreenStatus("${timeLeftText(date, today)} · $seenBy")
        }

        else -> {
            ScreenStatus("${stringResource(Res.string.documents_mobile_document_expires, dateText(date).resolve())} · $seenBy")
        }
    }
}

/** "Expires on 3 Jan 2027", or that it has no date. */
@Composable
internal fun expiryDateText(
    document: DocumentSummary,
    today: LocalDate?,
): String {
    val date = document.expiresOn ?: return stringResource(Res.string.documents_expiry_none)
    val text = if (document.stateOn(today).isPast) Res.string.documents_expiry_expired_on else Res.string.documents_expiry_on
    return stringResource(text, dateText(date).resolve())
}

/** Who sees it, in a word or two: "Only you", "The family", "3 people". */
@Composable
internal fun seenByText(
    document: DocumentSummary,
    people: DocumentPeople,
): String =
    when (document.sharing) {
        DocumentSharing.Private -> {
            stringResource(Res.string.documents_sees_only_you)
        }

        DocumentSharing.Family -> {
            stringResource(Res.string.documents_sees_family)
        }

        DocumentSharing.Chosen -> {
            val count = people.seers(document).size
            pluralStringResource(Res.plurals.documents_mobile_document_people, count, count)
        }
    }

/** Who sees it, by name where they were chosen: "You, Tomek and Ewa see it". */
@Composable
internal fun whoSeesText(
    document: DocumentSummary,
    people: DocumentPeople,
): String {
    if (document.sharing == DocumentSharing.Private) return stringResource(Res.string.documents_mobile_document_only_you_see)
    if (document.sharing == DocumentSharing.Family) return stringResource(Res.string.documents_mobile_document_family_sees)
    val seers = people.seers(document).sortedByDescending { it.isYou }
    val only = seers.singleOrNull()
    return when {
        only == null -> stringResource(Res.string.documents_mobile_document_people_see, listed(seers.map { it.nameOrYou }))
        only.isYou -> stringResource(Res.string.documents_mobile_document_only_you_see)
        else -> stringResource(Res.string.documents_mobile_document_one_person_sees, only.name)
    }
}

/** "Added by you", or by whom, and that they were removed since. */
@Composable
internal fun addedByText(
    document: DocumentSummary,
    people: DocumentPeople,
): String {
    val owner = people.person(document.ownerId)
    return when {
        owner.isYou -> stringResource(Res.string.documents_mobile_document_added_by_you)
        owner.removed && owner.member != null -> stringResource(Res.string.documents_mobile_document_added_by_removed, owner.name)
        else -> stringResource(Res.string.documents_mobile_document_added_by, owner.name)
    }
}
