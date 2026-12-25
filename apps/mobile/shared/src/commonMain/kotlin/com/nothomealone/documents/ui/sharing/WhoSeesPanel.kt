package com.nothomealone.documents.ui.sharing

import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.documents.data.DocumentPeople
import com.nothomealone.documents.data.DocumentPerson
import com.nothomealone.documents.data.DocumentSharing
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.ui.PersonAvatar
import com.nothomealone.documents.ui.listed
import com.nothomealone.documents.ui.name
import com.nothomealone.documents.ui.nameOrYou
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_mobile_sharing_chosen
import com.nothomealone.resources.documents_mobile_sharing_chosen_now
import com.nothomealone.resources.documents_mobile_sharing_family_now
import com.nothomealone.resources.documents_mobile_sharing_family_text
import com.nothomealone.resources.documents_mobile_sharing_getting
import com.nothomealone.resources.documents_mobile_sharing_only_you_now
import com.nothomealone.resources.documents_mobile_sharing_pick_one
import com.nothomealone.resources.documents_mobile_sharing_private_text
import com.nothomealone.resources.documents_mobile_sharing_share_with
import com.nothomealone.resources.documents_sharing_family
import com.nothomealone.resources.documents_sharing_leaves_you
import com.nothomealone.resources.documents_sharing_lose_sight
import com.nothomealone.resources.documents_sharing_make_private
import com.nothomealone.resources.documents_sharing_no_access
import com.nothomealone.resources.documents_sharing_none_to_pick
import com.nothomealone.resources.documents_sharing_owner_removed
import com.nothomealone.resources.documents_sharing_private
import com.nothomealone.resources.documents_sharing_share_with_chosen
import com.nothomealone.resources.documents_sharing_share_with_family
import com.nothomealone.resources.documents_sharing_title
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.loadIsSlow
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.serialization.json.Json
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * Who sees [document]: its owner alone, the family, or the members picked, from [startsOn]. It names whom a change
 * hides it from before it is saved. Once its owner was removed it can't be made private, and says why.
 */
@Composable
internal fun whoSeesPanel(
    document: FamilyDocument,
    people: DocumentPeople,
    busy: Boolean,
    onShare: (DocumentSharing, chosenMemberIds: List<String>) -> Unit,
    onClose: () -> Unit,
    startsOn: DocumentSharing = document.summary.sharing,
): DockPanel {
    var draft by rememberSaveable(stateSaver = sharingDraftSaver) { mutableStateOf(sharingDraftOf(document.summary, startsOn)) }
    val title = stringResource(Res.string.documents_sharing_title)
    return DockPanel(
        key = "document-who-sees",
        title = title,
        onClose = onClose,
        row = { ShareRow(draft, document, people, busy, onShare) },
    ) {
        PanelTitle(title, supporting = document.summary.title)
        WhoSeesContent(draft, document, people, onChange = { draft = it })
    }
}

private val sharingDraftSaver: Saver<SharingDraft, String> =
    Saver(save = { Json.encodeToString(it) }, restore = { Json.decodeFromString<SharingDraft>(it) })

@Composable
private fun WhoSeesContent(
    draft: SharingDraft,
    document: FamilyDocument,
    people: DocumentPeople,
    onChange: (SharingDraft) -> Unit,
) {
    val labels = DocumentSharing.entries.associateWith { stringResource(it.label) }
    SegmentedControl(
        options = DocumentSharing.entries.filter { it != DocumentSharing.Private || document.actions.makePrivate },
        selected = draft.sharing,
        onSelectedChange = { onChange(draft.copy(sharing = it)) },
        optionLabel = labels::getValue,
    )
    when (draft.sharing) {
        DocumentSharing.Private -> SharingText(Res.string.documents_mobile_sharing_private_text)
        DocumentSharing.Family -> SharingText(Res.string.documents_mobile_sharing_family_text)
        DocumentSharing.Chosen -> MembersToPick(draft, document, people, onChange)
    }
    if (people.accessKnown) LosingSight(draft.losingSight(document.summary, people))
    if (!document.actions.makePrivate) {
        PanelHint(stringResource(Res.string.documents_sharing_owner_removed, people.person(document.summary.ownerId).name))
    }
}

/** A sentence under the control, a little apart from it. */
@Composable
private fun SharingText(text: StringResource) = PanelText(stringResource(text), Modifier.padding(top = NhaSpacing.space2))

private val DocumentSharing.label: StringResource
    get() =
        when (this) {
            DocumentSharing.Private -> Res.string.documents_sharing_private
            DocumentSharing.Family -> Res.string.documents_sharing_family
            DocumentSharing.Chosen -> Res.string.documents_mobile_sharing_chosen
        }

@Composable
private fun MembersToPick(
    draft: SharingDraft,
    document: FamilyDocument,
    people: DocumentPeople,
    onChange: (SharingDraft) -> Unit,
) {
    if (!people.accessKnown) {
        PartLoading()
        return
    }
    val offered = draft.offered(document.summary, people)
    if (offered.isEmpty()) SharingText(Res.string.documents_sharing_none_to_pick)
    offered.forEach { person ->
        PersonToPick(person, picked = person.id in draft.picked, onPick = { onChange(draft.toggled(person.id)) })
    }
}

/** A member to pick, by face and name; one picked before who can't open Documents now says so. */
@Composable
internal fun PersonToPick(
    person: DocumentPerson,
    picked: Boolean,
    onPick: () -> Unit,
) = PickRow(
    text = person.nameOrYou,
    picked = picked,
    onPick = onPick,
    supporting = if (person.hasAccess) null else stringResource(Res.string.documents_sharing_no_access),
    lead = { PersonAvatar(person) },
    modifier = Modifier.testTag("document-pick-${person.id}"),
)

/** Whom the change hides the document from, and that the member themselves is among them. */
@Composable
private fun LosingSight(people: List<DocumentPerson>) {
    if (people.isEmpty()) return
    val names = people.filterNot { it.isYou }.map { it.name }
    val parts =
        listOfNotNull(
            listed(names).ifEmpty { null }?.let { stringResource(Res.string.documents_sharing_lose_sight, it) },
            if (people.any { it.isYou }) stringResource(Res.string.documents_sharing_leaves_you) else null,
        )
    PanelHint(parts.joinToString(" "))
}

@Composable
private fun ShareRow(
    draft: SharingDraft,
    document: FamilyDocument,
    people: DocumentPeople,
    busy: Boolean,
    onShare: (DocumentSharing, List<String>) -> Unit,
) = DockButtonRow(
    text =
        when {
            !people.accessKnown && loadIsSlow() -> stringResource(Res.string.documents_mobile_sharing_getting)
            draft.nobodyPicked -> stringResource(Res.string.documents_mobile_sharing_pick_one)
            draft.isAsSaved(document.summary) -> stringResource(draft.sharing.asNow)
            else -> shareText(draft, people)
        },
    onClick = { onShare(draft.sharing, draft.chosenMemberIds) },
    enabled = people.accessKnown && !draft.nobodyPicked && !draft.isAsSaved(document.summary),
    busy = busy,
    modifier = Modifier.testTag("document-share"),
)

/** What the greyed button says while nothing would change. */
private val DocumentSharing.asNow: StringResource
    get() =
        when (this) {
            DocumentSharing.Private -> Res.string.documents_mobile_sharing_only_you_now
            DocumentSharing.Family -> Res.string.documents_mobile_sharing_family_now
            DocumentSharing.Chosen -> Res.string.documents_mobile_sharing_chosen_now
        }

@Composable
private fun shareText(
    draft: SharingDraft,
    people: DocumentPeople,
): String =
    when (draft.sharing) {
        DocumentSharing.Private -> {
            stringResource(Res.string.documents_sharing_make_private)
        }

        DocumentSharing.Family -> {
            stringResource(Res.string.documents_sharing_share_with_family)
        }

        DocumentSharing.Chosen -> {
            val only = draft.picked.singleOrNull()?.let(people::person)
            if (only != null && !only.isYou) {
                stringResource(Res.string.documents_mobile_sharing_share_with, only.name)
            } else {
                pluralStringResource(Res.plurals.documents_sharing_share_with_chosen, draft.picked.size, draft.picked.size)
            }
        }
    }
