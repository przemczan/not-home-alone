package com.nothomealone.notes.ui.checklist

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.data.cache.LoadState
import com.nothomealone.notes.data.ChecklistItem
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.notes_checklist_done
import com.nothomealone.resources.notes_checklist_label
import com.nothomealone.resources.notes_checklist_load_failed
import com.nothomealone.states.OfflineGuard
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ProgressBar
import com.nothomealone.ui.components.ProgressBarVariant
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * A saved note's checklist under its text (design 8.4): "Checklist" with "3 of 8 done" and a progress bar, its
 * items, and "Add an item" at the end while the note holds fewer than 200. Nothing shows while it loads, or
 * while it has no items until [SavedChecklist.startAdding]; a failed load shows a line that tries again.
 *
 * With [canEdit] the whole row ticks an item, tapping its text edits it in place (saved as it loses the focus,
 * emptied it keeps its text), Enter there opens an input for a new item under it, Backspace in the emptied text
 * deletes it, and a long-press opens its sheet: Indent or Outdent, Move up, Move down and Delete. Without, the
 * items are read-only. Each change is saved on its own, guarded by [guard] while offline; failures come out
 * of [SavedChecklist.failures]. Rows are tagged `checklist-item-<id>`, the end input `checklist-add`, the input
 * under an item `checklist-new-item` and the failed load `checklist-load-failed`.
 */
@Composable
fun ChecklistSection(
    checklist: SavedChecklist,
    canEdit: Boolean,
    guard: OfflineGuard,
    modifier: Modifier = Modifier,
) {
    val flow = remember(checklist) { checklist.items }
    val state by flow.collectAsState(LoadState.Loading)
    when (val loaded = state) {
        // The note's text shows meanwhile; the items come in under it.
        LoadState.Loading -> Unit

        is LoadState.Error -> LoadFailedLine(onRetry = checklist::retry, modifier = modifier)

        is LoadState.Content -> SavedChecklistItems(checklist, loaded.data, canEdit, guard, modifier)
    }
}

@Composable
private fun SavedChecklistItems(
    checklist: SavedChecklist,
    items: List<ChecklistItem>,
    canEdit: Boolean,
    guard: OfflineGuard,
    modifier: Modifier,
) {
    if (items.isEmpty() && !(canEdit && checklist.started)) return
    val offline by guard.isOffline.collectAsState()
    val scope = rememberCoroutineScope()
    val sheet = rememberBottomSheetState()
    var sheetItemId by remember { mutableStateOf<String?>(null) }
    val ids = items.map { it.id }
    val canAdd = canEdit && canAddTo(items.size)
    Column(modifier = modifier.fillMaxWidth()) {
        if (items.isNotEmpty()) ChecklistHeader(ticked = items.count { it.ticked }, count = items.size)
        items.forEachIndexed { index, item ->
            key(item.id) {
                SavedItemRow(
                    checklist = checklist,
                    item = item,
                    index = index,
                    ids = ids,
                    canEdit = canEdit,
                    canAdd = canAdd,
                    offline = offline,
                    guard = guard,
                    onLongPress = {
                        sheetItemId = item.id
                        scope.launch { sheet.show() }
                    },
                )
            }
            val insertion = checklist.insertion
            if (canAdd && insertion?.afterItemId == item.id) {
                // Keyed by its session, so it keeps the focus as it moves under each item it adds.
                key("new-${insertion.session}") { InsertionRow(checklist, insertion, guard, offline) }
            }
        }
        if (canAdd) {
            NewItemRow(
                startIndent = 0,
                focusRequest = checklist.addFocusRequest.takeIf { it > 0 },
                tag = "checklist-add",
                offline = offline,
                onEnter = { state, indent -> addAtEnd(checklist, guard, state, indent) },
                onLeave = { state, indent -> addAtEnd(checklist, guard, state, indent) },
            )
        }
    }
    val sheetIndex = items.indexOfFirst { it.id == sheetItemId }
    val sheetItem = items.getOrNull(sheetIndex)
    ChecklistItemSheet(
        state = sheet,
        title = sheetItem?.text.orEmpty(),
        actions = sheetItem?.let { savedItemActions(checklist, it, sheetIndex, ids) },
        offline = offline,
        run = guard::guard,
    )
}

@Composable
private fun SavedItemRow(
    checklist: SavedChecklist,
    item: ChecklistItem,
    index: Int,
    ids: List<String>,
    canEdit: Boolean,
    canAdd: Boolean,
    offline: Boolean,
    guard: OfflineGuard,
    onLongPress: () -> Unit,
) {
    ChecklistItemRow(
        text = item.text,
        indent = item.indent,
        ticked = item.ticked,
        box = if (canEdit) ItemBox.Tick else ItemBox.ReadOnly,
        tag = "checklist-item-${item.id}",
        offline = offline,
        editing = canEdit && checklist.editingItemId == item.id,
        onTick = if (canEdit) ({ ticked -> guard.guard { checklist.setTicked(item, ticked) } }) else null,
        onEdit = if (canEdit) ({ guard.guard { checklist.startEditing(item.id) } }) else null,
        onLongPress = if (canEdit) onLongPress else null,
        onKey = { key, text ->
            val action =
                checklistKeyAction(
                    key = key,
                    text = text,
                    indent = item.indent,
                    canAdd = canAdd,
                    canMoveUp = index > 0,
                    canMoveDown = index < ids.size - 1,
                )
            action?.let { guard.guard { runKey(checklist, item, index, ids, text.toString(), it) } }
            action != null
        },
        onLeave = { typed ->
            // Nothing to send leaves the input at once, offline too; a change waits for the connection.
            if (textEdit(item.text, typed) == TextEdit.Unchanged) {
                checklist.finishEditing(item, typed)
            } else {
                guard.guard { checklist.finishEditing(item, typed) }
            }
        },
    )
}

private fun runKey(
    checklist: SavedChecklist,
    item: ChecklistItem,
    index: Int,
    ids: List<String>,
    typed: String,
    action: ChecklistKeyAction,
) {
    when (action) {
        is ChecklistKeyAction.AddBelow -> checklist.addBelow(item)
        ChecklistKeyAction.DeleteEmpty -> checklist.deleteEmpty(item, focusItemId = focusAfterDelete(ids, index))
        ChecklistKeyAction.Indent -> checklist.setIndent(item, item.indent + 1)
        ChecklistKeyAction.Outdent -> checklist.setIndent(item, item.indent - 1)
        ChecklistKeyAction.MoveUp -> moveUpPlace(ids, index)?.let { checklist.move(item, it.afterKey) }
        ChecklistKeyAction.MoveDown -> moveDownPlace(ids, index)?.let { checklist.move(item, it.afterKey) }
    }
}

private fun savedItemActions(
    checklist: SavedChecklist,
    item: ChecklistItem,
    index: Int,
    ids: List<String>,
) = ItemSheetActions(
    onIndent = if (canIndent(item.indent)) ({ checklist.setIndent(item, item.indent + 1) }) else null,
    onOutdent = if (canOutdent(item.indent)) ({ checklist.setIndent(item, item.indent - 1) }) else null,
    onMoveUp = moveUpPlace(ids, index)?.let { place -> { checklist.move(item, place.afterKey) } },
    onMoveDown = moveDownPlace(ids, index)?.let { place -> { checklist.move(item, place.afterKey) } },
    onDelete = { checklist.delete(item) },
)

/** The input under an item, as Enter there opens it: each Enter adds what was typed and moves it under that item. */
@Composable
private fun InsertionRow(
    checklist: SavedChecklist,
    insertion: Insertion,
    guard: OfflineGuard,
    offline: Boolean,
) {
    NewItemRow(
        startIndent = insertion.indent,
        focusRequest = insertion.afterItemId,
        tag = "checklist-new-item",
        offline = offline,
        onEnter = { state, indent ->
            val typed = state.text.toString()
            if (newItemText(typed) == null) {
                checklist.submitInsertion(typed, indent, onSent = {}, onFailed = {})
            } else {
                guard.guard {
                    checklist.submitInsertion(typed, indent, onSent = { state.clearText() }, onFailed = { state.restore(typed) })
                }
            }
        },
        onLeave = { state, indent ->
            val typed = state.text.toString()
            val hasText = newItemText(typed) != null
            if (hasText) guard.guard { checklist.leaveInsertion(typed, indent) } else checklist.leaveInsertion(typed, indent)
        },
        onBackspaceEmpty = checklist::closeInsertion,
    )
}

/** "Add an item": what was typed goes last, and the input stays for the next. */
private fun addAtEnd(
    checklist: SavedChecklist,
    guard: OfflineGuard,
    state: TextFieldState,
    indent: Int,
) {
    val typed = state.text.toString()
    if (newItemText(typed) == null) return
    guard.guard {
        state.clearText()
        checklist.add(typed, indent, afterItemId = null, onFailed = { state.restore(typed) })
    }
}

/** "Checklist" and "3 of 8 done" over a progress bar, green as it fills (design 8.4). */
@Composable
private fun ChecklistHeader(
    ticked: Int,
    count: Int,
) {
    val colors = NhaTheme.colors
    val done = pluralStringResource(Res.plurals.notes_checklist_done, count, ticked.toString(), count)
    Row(
        modifier =
            Modifier.fillMaxWidth().padding(
                start = NhaSpacing.space4,
                end = NhaSpacing.space4,
                top = NhaSpacing.space1,
                bottom = NhaSpacing.space2,
            ),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = stringResource(Res.string.notes_checklist_label),
            style = NhaTheme.typography.sectionTitle,
            color = colors.foreground,
            modifier = Modifier.weight(1f),
        )
        Text(text = done, style = NhaTheme.typography.bodySm, color = colors.mutedForeground, modifier = Modifier.testTag("checklist-done"))
    }
    // The words above say how far along it is, so the bar is left out for screen readers.
    ProgressBar(
        progress = if (count == 0) 0f else ticked.toFloat() / count,
        variant = ProgressBarVariant.Success,
        modifier =
            Modifier
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, bottom = NhaSpacing.space2)
                .clearAndSetSemantics {},
    )
}

/** "The checklist couldn't be loaded. Try again.", a line that loads it again. */
@Composable
private fun LoadFailedLine(
    onRetry: () -> Unit,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    UnstyledButton(
        onClick = onRetry,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.CenterStart,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space12)
                .testTag("checklist-load-failed")
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (pressed) colors.accentPressed else Color.Transparent),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon = Res.drawable.ic_refresh_cw, contentDescription = null, size = NhaSpacing.space4, tint = colors.destructiveText)
            Text(
                text = stringResource(Res.string.notes_checklist_load_failed),
                style = NhaTheme.typography.bodySm,
                color = colors.destructiveText,
            )
        }
    }
}
