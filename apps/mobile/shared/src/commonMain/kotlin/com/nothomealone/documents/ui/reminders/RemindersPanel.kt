package com.nothomealone.documents.ui.reminders

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.documents.data.DocumentPeople
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.data.MAX_REMINDER_CHOICES
import com.nothomealone.documents.data.ReminderChoice
import com.nothomealone.documents.ui.PersonAvatar
import com.nothomealone.documents.ui.nameOrYou
import com.nothomealone.documents.ui.sharing.PersonToPick
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_mobile_sharing_getting
import com.nothomealone.resources.documents_reminders_always
import com.nothomealone.resources.documents_reminders_before
import com.nothomealone.resources.documents_reminders_nobody_else
import com.nothomealone.resources.documents_reminders_picked
import com.nothomealone.resources.documents_reminders_save
import com.nothomealone.resources.documents_reminders_title
import com.nothomealone.resources.documents_reminders_who
import com.nothomealone.text.dateText
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.loadIsSlow
import kotlinx.serialization.json.Json
import org.jetbrains.compose.resources.stringResource

/** When [document] reminds before its date, up to five times, and whom besides its owner. */
@Composable
internal fun remindersPanel(
    document: FamilyDocument,
    people: DocumentPeople,
    busy: Boolean,
    onSave: (times: List<ReminderChoice>, memberIds: List<String>) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    var draft by rememberSaveable(stateSaver = remindersDraftSaver) { mutableStateOf(remindersDraftOf(document)) }
    val title = stringResource(Res.string.documents_reminders_title)
    return DockPanel(
        key = "document-reminders",
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text =
                    stringResource(
                        if (!people.accessKnown && loadIsSlow()) {
                            Res.string.documents_mobile_sharing_getting
                        } else {
                            Res.string.documents_reminders_save
                        },
                    ),
                onClick = { onSave(draft.times, draft.memberIds) },
                enabled = people.accessKnown,
                busy = busy,
                modifier = Modifier.testTag("document-reminders-save"),
            )
        },
    ) {
        PanelTitle(
            title = title,
            supporting = document.summary.expiresOn?.let { stringResource(Res.string.documents_reminders_before, dateText(it).resolve()) },
        )
        ReminderTimes(draft, onChange = { draft = it })
        PanelLabel(stringResource(Res.string.documents_reminders_who))
        WhoIsReminded(draft, document, people, onChange = { draft = it })
    }
}

private val remindersDraftSaver: Saver<RemindersDraft, String> =
    Saver(save = { Json.encodeToString(it) }, restore = { Json.decodeFromString<RemindersDraft>(it) })

@Composable
private fun ReminderTimes(
    draft: RemindersDraft,
    onChange: (RemindersDraft) -> Unit,
) {
    ChipGroup {
        ReminderChoice.entries.forEach { time ->
            ChoiceChip(
                text = stringResource(time.label),
                selected = time in draft.times,
                onSelectedChange = { onChange(draft.toggled(time)) },
                enabled = draft.mayToggle(time),
            )
        }
    }
    PanelHint(stringResource(Res.string.documents_reminders_picked, draft.times.size.toString(), MAX_REMINDER_CHOICES.toString()))
}

@Composable
private fun WhoIsReminded(
    draft: RemindersDraft,
    document: FamilyDocument,
    people: DocumentPeople,
    onChange: (RemindersDraft) -> Unit,
) {
    val owner = people.person(document.summary.ownerId)
    if (!owner.removed) {
        ScreenRow(
            title = owner.nameOrYou,
            supporting = if (owner.isYou) stringResource(Res.string.documents_reminders_always) else null,
            lead = { PersonAvatar(owner) },
        )
    }
    if (!people.accessKnown) {
        PartLoading()
        return
    }
    val offered = draft.offered(document, people)
    if (offered.isEmpty()) PanelHint(stringResource(Res.string.documents_reminders_nobody_else))
    offered.forEach { person ->
        PersonToPick(person, picked = person.id in draft.memberIds, onPick = { onChange(draft.toggled(person.id)) })
    }
}
