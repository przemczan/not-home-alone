package com.nothomealone.notes.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.nothomealone.chat.ui.listTime
import com.nothomealone.notes.data.NoteSummary
import com.nothomealone.notes.data.plainPreview
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_pin
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.notes_checklist_done
import com.nothomealone.resources.notes_filing_menu
import com.nothomealone.resources.notes_filing_pinned
import com.nothomealone.resources.notes_list_private
import com.nothomealone.resources.notes_list_saved_at
import com.nothomealone.resources.notes_list_shared
import com.nothomealone.resources.notes_note_unknown_member
import com.nothomealone.resources.notes_untitled
import com.nothomealone.shell.memberColor
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/**
 * A note's card in the notes list (design 8.1 and 8.2, `.notes-card`): tinted with the note's colour, its
 * title or "Untitled" with a pin mark when pinned, two lines of its text as plain text, and the meta line:
 * Private or Shared, who saved it last and when, and "3 of 8 done" when it has checklist items. Tap opens
 * it; long-press opens its actions (8.7). [savedByName] is the display name of [NoteSummary.updatedBy],
 * resolved by the caller from the family's members; null when they are no longer in the family. Tagged
 * `note-card-<id>`.
 */
@Composable
internal fun NoteCard(
    note: NoteSummary,
    savedByName: String?,
    now: Instant,
    onClick: () -> Unit,
    onLongClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    Card(
        modifier = modifier.fillMaxWidth().testTag("note-card-${note.id}"),
        onClick = onClick,
        onLongClick = onLongClick,
        onLongClickLabel = stringResource(Res.string.notes_filing_menu),
        tint = note.colour?.let { memberColor(it.apiValue).subtle },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space3Point5),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                Text(
                    text = note.title.ifBlank { stringResource(Res.string.notes_untitled) },
                    style = NhaTheme.typography.cardTitle,
                    color = colors.foreground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (note.pinned) {
                    Icon(
                        icon = Res.drawable.ic_pin,
                        contentDescription = stringResource(Res.string.notes_filing_pinned),
                        size = NhaSpacing.space4Point5,
                        tint = colors.mutedForeground,
                    )
                }
            }
            val preview = plainPreview(note.preview)
            if (preview.isNotEmpty()) {
                Text(
                    text = preview,
                    style = NhaTheme.typography.bodySm,
                    color = colors.mutedForeground,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            NoteMeta(note = note, savedByName = savedByName, now = now)
        }
    }
}

/** `.notes-meta`: the lock or the people, Private or Shared, "<name>, <time>", and the checklist's count at the end. */
@Composable
private fun NoteMeta(
    note: NoteSummary,
    savedByName: String?,
    now: Instant,
) {
    val tone = NhaTheme.colors.mutedForeground
    val style = NhaTheme.typography.bodySm
    Row(
        modifier = Modifier.fillMaxWidth().padding(top = NhaSpacing.space1),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
    ) {
        Icon(
            icon = if (note.shared) Res.drawable.ic_users else Res.drawable.ic_lock,
            contentDescription = null,
            size = NhaSpacing.space4,
            tint = tone,
        )
        Text(
            text = stringResource(if (note.shared) Res.string.notes_list_shared else Res.string.notes_list_private),
            style = style,
            color = tone,
            maxLines = 1,
        )
        Text(text = "·", style = style, color = tone, maxLines = 1)
        val name = savedByName ?: stringResource(Res.string.notes_note_unknown_member)
        Text(
            text = stringResource(Res.string.notes_list_saved_at, name, listTime(note.updatedAt, now, TimeZone.currentSystemDefault())),
            style = style,
            color = tone,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f, fill = false),
        )
        if (note.checklistCount > 0) {
            Spacer(modifier = Modifier.weight(1f))
            Icon(icon = Res.drawable.ic_list_checks, contentDescription = null, size = NhaSpacing.space4, tint = tone)
            Text(
                text =
                    pluralStringResource(
                        Res.plurals.notes_checklist_done,
                        note.checklistCount,
                        note.checklistTickedCount.toString(),
                        note.checklistCount,
                    ),
                style = style,
                color = tone,
                maxLines = 1,
            )
        }
    }
}
