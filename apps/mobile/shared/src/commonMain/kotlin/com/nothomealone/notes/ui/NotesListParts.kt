package com.nothomealone.notes.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.members.Member
import com.nothomealone.notes.data.NoteDetails
import com.nothomealone.notes.data.NoteSummary
import com.nothomealone.notes.data.noteSectionsOf
import com.nothomealone.notes.ui.components.NoteCard
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_pin
import com.nothomealone.resources.notes_filing_pinned
import com.nothomealone.resources.notes_list_loading
import com.nothomealone.resources.notes_list_other_notes
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import kotlin.time.Instant

/**
 * [notes] as cards, "Pinned" first and then "Other notes" (design 8.1 and 8.2); with no pinned note the rest
 * go under no heading. A card opens its note on [onOpen] and its actions (8.7) on [onActions].
 */
internal fun LazyListScope.noteCards(
    notes: List<NoteSummary>,
    members: List<Member>,
    now: Instant,
    onOpen: (NoteSummary) -> Unit,
    onActions: (NoteSummary) -> Unit,
) {
    val sections = noteSectionsOf(notes)
    if (sections.pinned.isNotEmpty()) {
        item(key = "pinned-title") { NotesSectionTitle(Res.string.notes_filing_pinned, icon = Res.drawable.ic_pin) }
        noteItems(sections.pinned, members, now, onOpen, onActions)
        if (sections.other.isNotEmpty()) {
            item(key = "other-title") { NotesSectionTitle(Res.string.notes_list_other_notes) }
        }
    }
    noteItems(sections.other, members, now, onOpen, onActions)
}

private fun LazyListScope.noteItems(
    notes: List<NoteSummary>,
    members: List<Member>,
    now: Instant,
    onOpen: (NoteSummary) -> Unit,
    onActions: (NoteSummary) -> Unit,
) {
    items(notes, key = { it.id }) { note ->
        NoteCard(
            note = note,
            savedByName = members.find { it.id == note.updatedBy }?.displayName,
            now = now,
            onClick = { onOpen(note) },
            onLongClick = { onActions(note) },
            modifier = Modifier.padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space1),
        )
    }
}

/** A heading over a part of the list (`.sh`): Folders, Pinned or Other notes. */
@Composable
internal fun NotesSectionTitle(
    title: StringResource,
    icon: DrawableResource? = null,
) {
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space4, bottom = NhaSpacing.space2)
                .semantics(mergeDescendants = true) { heading() },
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(icon = icon, contentDescription = null, size = NhaSpacing.space4, tint = NhaTheme.colors.subtleForeground)
        }
        Text(text = stringResource(title), style = NhaTheme.typography.overline, color = NhaTheme.colors.subtleForeground)
    }
}

/** Cards shaped like the notes', while they first load (design 11.1). */
@Composable
internal fun NotesSkeleton() {
    SkeletonGroup(contentDescription = stringResource(Res.string.notes_list_loading)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        ) {
            repeat(SKELETON_CARDS) {
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space3Point5),
                        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
                    ) {
                        Skeleton(modifier = Modifier.fillMaxWidth(TITLE_WIDTH).height(NhaSpacing.space4))
                        Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space3))
                        Skeleton(
                            modifier = Modifier.fillMaxWidth(META_WIDTH).height(NhaSpacing.space3),
                            shape = RoundedCornerShape(NhaRadius.full),
                        )
                    }
                }
            }
        }
    }
}

/** A note's address on the member's server, which Copy link copies, as the web's `/notes/<id>`. */
@Composable
internal fun rememberNoteLink(authRepository: AuthRepository = koinInject()): (NoteDetails) -> String {
    val session by authRepository.session.collectAsStateWithLifecycle()
    val origin = (session as? SessionState.SignedIn)?.server?.origin.orEmpty()
    return { note -> "$origin/notes/${note.id}" }
}

/** Room under the last card, so the New note button covers none of it. */
internal val NOTES_FAB_ROOM = NhaSpacing.space24

private const val SKELETON_CARDS = 3
private const val TITLE_WIDTH = 0.5f
private const val META_WIDTH = 0.35f
