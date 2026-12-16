package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_chevron_down
import com.nothomealone.resources.ic_star
import com.nothomealone.resources.ic_star_off
import com.nothomealone.resources.shopping_list_favourites_star
import com.nothomealone.resources.shopping_list_favourites_unstar
import com.nothomealone.resources.shopping_list_item_add
import com.nothomealone.resources.shopping_list_item_category
import com.nothomealone.resources.shopping_list_item_delete
import com.nothomealone.resources.shopping_list_item_delete_cancel
import com.nothomealone.resources.shopping_list_item_delete_confirm
import com.nothomealone.resources.shopping_list_item_delete_confirm_body
import com.nothomealone.resources.shopping_list_item_delete_confirm_title
import com.nothomealone.resources.shopping_list_item_discard
import com.nothomealone.resources.shopping_list_item_discard_body
import com.nothomealone.resources.shopping_list_item_discard_title
import com.nothomealone.resources.shopping_list_item_keep_editing
import com.nothomealone.resources.shopping_list_item_name
import com.nothomealone.resources.shopping_list_item_needs_name
import com.nothomealone.resources.shopping_list_item_new_title
import com.nothomealone.resources.shopping_list_item_no_unit
import com.nothomealone.resources.shopping_list_item_note
import com.nothomealone.resources.shopping_list_item_quantity
import com.nothomealone.resources.shopping_list_item_quantity_invalid
import com.nothomealone.resources.shopping_list_item_save
import com.nothomealone.resources.shopping_list_item_unit
import com.nothomealone.resources.shopping_list_offline_needs_connection
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.ItemUnit
import com.nothomealone.shoppinglist.data.ShoppingItem
import com.nothomealone.shoppinglist.data.favouriteNamed
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Chip
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.Menu
import com.nothomealone.ui.components.MenuItem
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/** What the item sheet is open on: one of the list's items, or a new item with the name typed so far. */
internal sealed interface ItemSheetTarget {
    data class Existing(
        val itemId: String,
    ) : ItemSheetTarget

    data class New(
        val name: String,
    ) : ItemSheetTarget
}

/** Which item the sheet is open on, and the sheet itself. Made with [rememberItemSheetState]. */
@Stable
internal class ItemSheetState(
    private val scope: CoroutineScope,
    val sheet: BottomSheetState,
) {
    var target: ItemSheetTarget? by mutableStateOf(null)
        private set

    /** A tap on an item's row. */
    fun openItem(itemId: String) = open(ItemSheetTarget.Existing(itemId))

    /** Quick add's sliders, with the name typed so far. */
    fun openNew(name: String) = open(ItemSheetTarget.New(name))

    fun close() {
        scope.launch { sheet.hide() }
    }

    /** The sheet is off screen. */
    fun closed() {
        target = null
    }

    private fun open(target: ItemSheetTarget) {
        this.target = target
        scope.launch { sheet.show() }
    }
}

@Composable
internal fun rememberItemSheetState(): ItemSheetState {
    val scope = rememberCoroutineScope()
    val sheet = rememberBottomSheetState(fullHeight = true)
    return remember(scope, sheet) { ItemSheetState(scope, sheet) }
}

/** The item sheet's fields as typed, and the [opened] draft they started from, to know what changed. */
@Stable
private class ItemForm(
    val opened: ItemDraft,
) {
    val name = TextFieldState(opened.name)
    val quantity = TextFieldState(opened.quantity)
    val note = TextFieldState(opened.note)
    var unit by mutableStateOf(opened.unit)
    var category by mutableStateOf(opened.category)

    /** Whether Save was pressed, so the fields say what is wrong. */
    var tried by mutableStateOf(false)

    val draft: ItemDraft get() = ItemDraft(name.text.toString(), quantity.text.toString(), unit, category, note.text.toString())

    val changed: Boolean get() = draft != opened
}

/**
 * The item sheet (design 6.4) over [uiState]'s list, on [state]'s target: for a member who may change the
 * items, every field of shopping-list 0002 (name, quantity, unit, category in the family's order, note),
 * the favourite star, which needs a connection, Save, and Delete the item for its adder, a Parent or an
 * admin, asked first and needing a connection; for a new item, the same fields and "Add the item". Others
 * see the fields read-only. With unsaved changes, closing asks before discarding them. An item deleted
 * meanwhile closes it.
 */
@Composable
internal fun ItemSheet(
    state: ItemSheetState,
    uiState: ShoppingListUiState,
    actions: ShoppingListActions,
) {
    val target = state.target
    val shown =
        (target as? ItemSheetTarget.Existing)?.let { open ->
            uiState.data
                ?.shown
                ?.items
                ?.firstOrNull { it.item.id == open.itemId }
        }
    // The item as the sheet opened on it: another member's change meanwhile must not be sent back as this one's.
    val opened = remember(target) { shown?.item }
    LaunchedEffect(target, shown == null) {
        if (target is ItemSheetTarget.Existing && shown == null) state.close()
    }
    val language = quantityLanguage()
    val form =
        remember(target) {
            when (target) {
                is ItemSheetTarget.New -> ItemForm(ItemDraft.new(target.name, language))
                is ItemSheetTarget.Existing -> opened?.let { ItemForm(ItemDraft.of(it, language)) }
                null -> null
            }
        }
    val editable = uiState.mayChangeItems
    var discarding by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }

    fun save() {
        val current = form ?: return
        current.tried = true
        val fields = current.draft.read() ?: return
        if (opened == null) actions.onAdd(newItemOf(fields)) else actions.onEdit(opened, changesOf(opened, fields))
        state.close()
    }
    BottomSheet(
        state = state.sheet,
        onDismiss = state::closed,
        title = opened?.name ?: stringResource(Res.string.shopping_list_item_new_title),
        dismissable = !(editable && form?.changed == true),
        onDismissBlocked = { discarding = true },
        footer =
            if (editable && form != null) {
                {
                    ItemSheetFooter(
                        isNew = opened == null,
                        mayDelete =
                            opened != null && uiState.data?.let {
                                uiState.permissions.mayDeleteItem(
                                    it.shown.list,
                                    opened,
                                )
                            } == true,
                        needsConnection = uiState.needsConnection,
                        onDelete = { deleting = true },
                        onSave = ::save,
                    )
                }
            } else {
                null
            },
    ) {
        if (form != null) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
            ) {
                if (editable) {
                    if (opened != null && uiState.permissions.mayChangeFavourites) {
                        FavouriteToggle(
                            favourite = favouriteNamed(uiState.suggestions, opened.name) != null,
                            needsConnection = uiState.needsConnection,
                            onSetFavourite = { actions.onSetFavourite(opened.name, it) },
                        )
                    }
                    ItemFormFields(form = form, categoryOrder = uiState.categoryOrder)
                } else if (opened != null) {
                    ReadOnlyFields(opened)
                }
            }
        }
    }
    Dialog(
        visible = discarding,
        title = stringResource(Res.string.shopping_list_item_discard_title),
        text = stringResource(Res.string.shopping_list_item_discard_body),
        confirm =
            DialogAction(stringResource(Res.string.shopping_list_item_discard)) {
                discarding = false
                state.close()
            },
        dismiss = DialogAction(stringResource(Res.string.shopping_list_item_keep_editing)) { discarding = false },
        destructive = true,
    )
    Dialog(
        visible = deleting,
        title = stringResource(Res.string.shopping_list_item_delete_confirm_title, opened?.name.orEmpty()),
        text = stringResource(Res.string.shopping_list_item_delete_confirm_body),
        confirm =
            DialogAction(stringResource(Res.string.shopping_list_item_delete_confirm)) {
                deleting = false
                opened?.let(actions.onDeleteItem)
                state.close()
            },
        dismiss = DialogAction(stringResource(Res.string.shopping_list_item_delete_cancel)) { deleting = false },
        destructive = true,
    )
}

@Composable
private fun ItemFormFields(
    form: ItemForm,
    categoryOrder: List<Category>,
) {
    val needsName = form.tried && form.name.text.isBlank()
    val quantityInvalid = form.tried && parseQuantity(form.quantity.text.toString()) == null
    Field(
        label = stringResource(Res.string.shopping_list_item_name),
        error = if (needsName) stringResource(Res.string.shopping_list_item_needs_name) else null,
    ) { control ->
        Input(
            state = form.name,
            field = control,
            inputTransformation = InputTransformation.maxLength(ITEM_NAME_MAX_LENGTH),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        )
    }
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
        Field(
            label = stringResource(Res.string.shopping_list_item_quantity),
            error = if (quantityInvalid) stringResource(Res.string.shopping_list_item_quantity_invalid) else null,
            modifier = Modifier.weight(1f),
        ) { control ->
            Input(state = form.quantity, field = control, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
        }
        Field(label = stringResource(Res.string.shopping_list_item_unit), modifier = Modifier.weight(1f)) {
            UnitPicker(unit = form.unit, onUnit = { form.unit = it })
        }
    }
    Field(label = stringResource(Res.string.shopping_list_item_category)) {
        CategoryChips(order = categoryOrder, selected = form.category, onSelect = { form.category = it })
    }
    Field(label = stringResource(Res.string.shopping_list_item_note)) { control ->
        Input(
            state = form.note,
            field = control,
            singleLine = false,
            inputTransformation = InputTransformation.maxLength(ITEM_NOTE_MAX_LENGTH),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        )
    }
}

/** The unit as a button that opens the units: No unit, then each of them. */
@Composable
private fun UnitPicker(
    unit: ItemUnit?,
    onUnit: (ItemUnit?) -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }
    val noUnit = stringResource(Res.string.shopping_list_item_no_unit)
    Menu(
        expanded = expanded,
        onExpandedChange = { expanded = it },
        anchor = {
            Button(
                text = unit?.let { stringResource(unitName(it)) } ?: noUnit,
                onClick = { expanded = true },
                variant = ButtonVariant.Secondary,
                trailingIcon = Res.drawable.ic_chevron_down,
                modifier = Modifier.fillMaxWidth(),
            )
        },
    ) {
        MenuItem(text = noUnit, onClick = {
            onUnit(null)
            expanded = false
        })
        ItemUnit.entries.forEach { choice ->
            MenuItem(text = stringResource(unitName(choice)), onClick = {
                onUnit(choice)
                expanded = false
            })
        }
    }
}

/** The categories as chips in the family's order, scrolling sideways, the chosen one on. */
@Composable
private fun CategoryChips(
    order: List<Category>,
    selected: Category,
    onSelect: (Category) -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        (order + Category.entries).distinct().forEach { category ->
            Chip(text = stringResource(categoryName(category)), selected = category == selected, onSelectedChange = { onSelect(category) })
        }
    }
}

/** Stars the item's name as a family favourite, or unstars it; off with "Needs a connection" while [needsConnection]. */
@Composable
private fun FavouriteToggle(
    favourite: Boolean,
    needsConnection: Boolean,
    onSetFavourite: (Boolean) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
        Button(
            text = stringResource(if (favourite) Res.string.shopping_list_favourites_unstar else Res.string.shopping_list_favourites_star),
            onClick = { onSetFavourite(!favourite) },
            variant = ButtonVariant.Secondary,
            enabled = !needsConnection,
            leadingIcon = if (favourite) Res.drawable.ic_star_off else Res.drawable.ic_star,
        )
        if (needsConnection) NeedsConnectionHint()
    }
}

/** Save the item, or Add the item for a new one, and Delete the item when [mayDelete], off while [needsConnection]. */
@Composable
private fun ItemSheetFooter(
    isNew: Boolean,
    mayDelete: Boolean,
    needsConnection: Boolean,
    onDelete: () -> Unit,
    onSave: () -> Unit,
) {
    Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
        if (mayDelete && needsConnection) NeedsConnectionHint()
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
            if (mayDelete) {
                Button(
                    text = stringResource(Res.string.shopping_list_item_delete),
                    onClick = onDelete,
                    variant = ButtonVariant.DangerGhost,
                    enabled = !needsConnection,
                    modifier = Modifier.weight(1f),
                )
            }
            Button(
                text = stringResource(if (isNew) Res.string.shopping_list_item_add else Res.string.shopping_list_item_save),
                onClick = onSave,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

/** A view-only member's sheet: the amount, the category and the note, as the web's read-only details. */
@Composable
private fun ReadOnlyFields(item: ShoppingItem) {
    val amount = amountText(item.quantity, item.unit).ifEmpty { formatQuantity(item.quantity, quantityLanguage()) }
    ReadOnlyField(stringResource(Res.string.shopping_list_item_quantity), amount)
    ReadOnlyField(stringResource(Res.string.shopping_list_item_category), stringResource(categoryName(item.category)))
    item.note?.let { ReadOnlyField(stringResource(Res.string.shopping_list_item_note), it) }
}

@Composable
private fun ReadOnlyField(
    label: String,
    value: String,
) {
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
        Text(text = label, style = NhaTheme.typography.label, color = NhaTheme.colors.mutedForeground)
        Text(text = value, style = NhaTheme.typography.body, color = NhaTheme.colors.foreground)
    }
}

/** "Needs a connection", under or over what it turns off. */
@Composable
internal fun NeedsConnectionHint(modifier: Modifier = Modifier) {
    Text(
        text = stringResource(Res.string.shopping_list_offline_needs_connection),
        style = NhaTheme.typography.caption,
        color = NhaTheme.colors.mutedForeground,
        modifier = modifier,
    )
}
