package com.nothomealone.notes.ui.checklist

import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.notes.data.ChecklistItem
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.notes_checklist_done
import com.nothomealone.resources.notes_checklist_ticked_by
import com.nothomealone.resources.notes_mobile_checklist_heading
import com.nothomealone.resources.notes_mobile_note_checklist_not_loaded
import com.nothomealone.states.OfflineGuard
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Checkbox
import com.nothomealone.ui.components.CheckboxShape
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.RowEmphasis
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.memberColor
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** What the rows of a saved note's checklist do; the ticks and the panel only for a member who may change it. */
internal class ChecklistRowActions(
    val onRetry: () -> Unit,
    val onTick: ((ChecklistItem, ticked: Boolean) -> Unit)?,
    val onOpen: ((itemId: String) -> Unit)?,
)

/**
 * A saved note's checklist among the rows of the note: how many are done, then its items, each with who ticked it.
 * Nothing shows while it loads or has no items, as the note's text is there already.
 */
internal fun LazyListScope.checklistSection(
    state: LoadState<List<ChecklistItem>>,
    member: (ChecklistItem) -> Member?,
    actions: ChecklistRowActions,
) {
    when (state) {
        LoadState.Loading -> {
            Unit
        }

        is LoadState.Error -> {
            item(key = "checklist-load-failed") {
                ScreenRow(
                    title = stringResource(Res.string.notes_mobile_note_checklist_not_loaded),
                    wrap = true,
                    lead = { Icon(icon = Res.drawable.ic_refresh_cw, contentDescription = null) },
                    onClick = actions.onRetry,
                    modifier = Modifier.testTag("checklist-load-failed"),
                )
            }
        }

        is LoadState.Content -> {
            if (state.data.isEmpty()) return
            item(key = "checklist-title") {
                val count = state.data.size
                val ticked = state.data.count { it.ticked }
                val done = pluralStringResource(Res.plurals.notes_checklist_done, count, ticked.toString(), count)
                SectionTitle(stringResource(Res.string.notes_mobile_checklist_heading, done), modifier = Modifier.testTag("checklist-done"))
            }
            items(state.data, key = { it.id }) { item ->
                ChecklistRow(
                    itemId = item.id,
                    text = item.text,
                    indent = item.indent,
                    ticked = item.ticked,
                    onTick = actions.onTick?.let { tick -> { ticked -> tick(item, ticked) } },
                    onOpen = actions.onOpen?.let { open -> { open(item.id) } },
                    trailing = member(item)?.let { { TickedBy(it) } },
                )
            }
        }
    }
}

/** One item, ticked by its circle and opened by the rest; the circle only shows while [onTick] is null. */
@Composable
internal fun ChecklistRow(
    itemId: String,
    text: String,
    indent: Int,
    ticked: Boolean,
    onTick: ((Boolean) -> Unit)?,
    onOpen: (() -> Unit)?,
    trailing: (@Composable () -> Unit)? = null,
) {
    ScreenRow(
        title = text,
        wrap = true,
        emphasis = if (ticked) RowEmphasis.Done else RowEmphasis.Plain,
        lead = {
            Checkbox(
                checked = ticked,
                onCheckedChange = { onTick?.invoke(it) },
                label = text,
                shape = CheckboxShape.Round,
                enabled = onTick != null,
                showLabel = false,
                modifier = Modifier.testTag("checklist-tick-$itemId"),
            )
        },
        trailing = trailing,
        onClick = onOpen,
        modifier = Modifier.padding(start = NhaSpacing.space8 * indent).testTag("checklist-item-$itemId"),
    )
}

@Composable
private fun TickedBy(member: Member) {
    val spoken = stringResource(Res.string.notes_checklist_ticked_by, member.displayName)
    Avatar(
        name = member.displayName,
        color = memberColor(member.colour),
        size = AvatarSize.Xs,
        photoUrl = member.avatarUrl,
        modifier = Modifier.clearAndSetSemantics { contentDescription = spoken },
    )
}

/** The panel of the item [itemId] of [items], or null once it is gone from the list. */
@Composable
internal fun savedItemPanel(
    checklist: SavedChecklist,
    items: List<ChecklistItem>,
    itemId: String,
    guard: OfflineGuard,
    onClose: () -> Unit,
): DockPanel? {
    val offline by guard.isOffline.collectAsState()
    val ids = items.map { it.id }
    val index = ids.indexOf(itemId)
    val item = items.getOrNull(index) ?: return null

    fun guarded(act: () -> Unit): () -> Unit = { guard.guard(act) }
    return checklistItemPanel(
        itemId = item.id,
        text = item.text,
        actions =
            ChecklistItemActions(
                onMoveUp = moveUpPlace(ids, index)?.let { place -> guarded { checklist.move(item, place.afterKey) } },
                onMoveDown = moveDownPlace(ids, index)?.let { place -> guarded { checklist.move(item, place.afterKey) } },
                onMoveIn = if (canIndent(item.indent)) guarded { checklist.setIndent(item, item.indent + 1) } else null,
                onMoveOut = if (canOutdent(item.indent)) guarded { checklist.setIndent(item, item.indent - 1) } else null,
                onDelete = guarded { checklist.delete(item, afterItemId = ids.getOrNull(index - 1)) },
                onSave = { text -> checklist.changeText(item, text) },
            ),
        onClose = onClose,
        offline = offline,
    )
}
