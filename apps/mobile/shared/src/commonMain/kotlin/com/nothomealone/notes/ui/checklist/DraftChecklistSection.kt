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
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.notes_checklist_item_text
import com.nothomealone.resources.notes_checklist_label
import com.nothomealone.resources.notes_checklist_new_item
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/**
 * A new note's checklist (docs/notes/spec.md: the note and its items are made together on Save): "Checklist",
 * its items as a saved checklist's rows with a dashed box that can't tick yet, and "Add an item" while it holds
 * fewer than 200. Tapping an item edits its text; the keys and the long-press sheet do what they do in a saved
 * checklist, and the only item stays so there is one to type in. With [focusFirstItem] it starts with one empty
 * item, or its first, edited. Rows are tagged `checklist-item-<key>` and "Add an item" `checklist-draft-add`.
 */
@Composable
fun DraftChecklistSection(
    draft: DraftChecklist,
    modifier: Modifier = Modifier,
    focusFirstItem: Boolean = false,
) {
    val scope = rememberCoroutineScope()
    val sheet = rememberBottomSheetState()
    var sheetKey by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(draft) { if (focusFirstItem) draft.start() }
    val items = draft.items
    val keys = items.map { it.key }
    Column(modifier = modifier.fillMaxWidth()) {
        Text(
            text = stringResource(Res.string.notes_checklist_label),
            style = NhaTheme.typography.sectionTitle,
            color = NhaTheme.colors.foreground,
            modifier =
                Modifier.padding(
                    start = NhaSpacing.space4,
                    end = NhaSpacing.space4,
                    top = NhaSpacing.space1,
                    bottom = NhaSpacing.space2,
                ),
        )
        items.forEachIndexed { index, item ->
            key(item.key) {
                ChecklistItemRow(
                    text = item.text,
                    indent = item.indent,
                    ticked = false,
                    box = ItemBox.Draft,
                    tag = "checklist-item-${item.key}",
                    offline = false,
                    editing = draft.editingKey == item.key,
                    onTick = null,
                    onEdit = { draft.edit(item.key) },
                    onLongPress = {
                        sheetKey = item.key
                        scope.launch { sheet.show() }
                    },
                    onKey = { key, text ->
                        val action =
                            checklistKeyAction(
                                key = key,
                                text = text,
                                indent = item.indent,
                                canAdd = draft.canAdd,
                                canMoveUp = index > 0,
                                canMoveDown = index < items.size - 1,
                                canDelete = draft.canDelete,
                            )
                        action?.let { runDraftKey(draft, item.key, it) }
                        action != null
                    },
                    onLeave = { typed ->
                        // The last keystroke may not have reached onTextChange yet.
                        draft.changeText(item.key, typed)
                        draft.finishEditing(item.key)
                    },
                    onTextChange = { draft.changeText(item.key, it) },
                )
            }
        }
        if (draft.canAdd) AddDraftItemRow(onClick = { draft.add() })
    }
    val sheetIndex = keys.indexOf(sheetKey)
    val sheetItem = items.getOrNull(sheetIndex)
    ChecklistItemSheet(
        state = sheet,
        title = sheetItem?.text?.trim()?.ifEmpty { null } ?: stringResource(Res.string.notes_checklist_item_text),
        actions = sheetItem?.let { draftItemActions(draft, it, sheetIndex, keys) },
        offline = false,
        run = { it() },
    )
}

private fun runDraftKey(
    draft: DraftChecklist,
    key: String,
    action: ChecklistKeyAction,
) {
    when (action) {
        is ChecklistKeyAction.AddBelow -> draft.add(afterKey = key, indent = action.indent)
        ChecklistKeyAction.DeleteEmpty -> draft.delete(key)
        ChecklistKeyAction.Indent -> draft.indent(key)
        ChecklistKeyAction.Outdent -> draft.outdent(key)
        ChecklistKeyAction.MoveUp -> draft.moveUp(key)
        ChecklistKeyAction.MoveDown -> draft.moveDown(key)
    }
}

private fun draftItemActions(
    draft: DraftChecklist,
    item: DraftChecklistItem,
    index: Int,
    keys: List<String>,
) = ItemSheetActions(
    onIndent = if (canIndent(item.indent)) ({ draft.indent(item.key) }) else null,
    onOutdent = if (canOutdent(item.indent)) ({ draft.outdent(item.key) }) else null,
    onMoveUp = moveUpPlace(keys, index)?.let { { draft.moveUp(item.key) } },
    onMoveDown = moveDownPlace(keys, index)?.let { { draft.moveDown(item.key) } },
    onDelete = if (draft.canDelete) ({ draft.delete(item.key) }) else null,
)

/** "Add an item" with the plus, as a saved checklist's: adds an empty item last and edits it. */
@Composable
private fun AddDraftItemRow(onClick: () -> Unit) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.CenterStart,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space12)
                .testTag("checklist-draft-add")
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (pressed) colors.accentPressed else Color.Transparent),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3Point5), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon = Res.drawable.ic_plus, contentDescription = null, tint = colors.mutedForeground)
            Text(
                text = stringResource(Res.string.notes_checklist_new_item),
                style = NhaTheme.typography.body,
                color = colors.mutedForeground,
            )
        }
    }
}
