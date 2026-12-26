package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_shopping_basket
import com.nothomealone.resources.shopping_list_item_category
import com.nothomealone.resources.shopping_list_item_name
import com.nothomealone.resources.shopping_list_item_no_unit
import com.nothomealone.resources.shopping_list_item_note
import com.nothomealone.resources.shopping_list_item_panel_add_note
import com.nothomealone.resources.shopping_list_item_quantity
import com.nothomealone.resources.shopping_list_item_quantity_invalid
import com.nothomealone.resources.shopping_list_item_unit
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.ItemUnit
import com.nothomealone.ui.components.ChipRow
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTextField
import com.nothomealone.ui.components.QuantityRow
import org.jetbrains.compose.resources.stringResource

/** An item's fields as typed, and the [opened] draft they started from, to know what changed. */
@Stable
internal class ItemForm(
    val opened: ItemDraft,
) {
    val name = TextFieldState(opened.name)
    val quantity = TextFieldState(opened.quantity)
    val note = TextFieldState(opened.note)
    var unit by mutableStateOf(opened.unit)
    var category by mutableStateOf(opened.category)

    private val draft: ItemDraft
        get() = ItemDraft(name.text.toString(), quantity.text.toString(), unit, category, note.text.toString())

    val changed: Boolean get() = draft != opened

    /** The fields, or null while the item has no name or its quantity isn't one. */
    val fields: ItemFields? get() = draft.read()
}

/**
 * An item's fields: its name, how many, the unit and the category as chips, those it opened with first so they
 * are in sight, and the note. The keyboard's Done on the name calls [onDone]; a new item starts on its name.
 */
@Composable
internal fun ItemFormFields(
    form: ItemForm,
    categoryOrder: List<Category>,
    onDone: () -> Unit,
    focusOnOpen: Boolean = false,
) {
    PanelNameField(
        state = form.name,
        placeholder = stringResource(Res.string.shopping_list_item_name),
        maxLength = ITEM_NAME_MAX_LENGTH,
        focusOnOpen = focusOnOpen,
        onDone = onDone,
    )
    QuantityField(form)
    UnitField(form)
    PanelLabel(stringResource(Res.string.shopping_list_item_category))
    ChipRow {
        (listOf(form.opened.category) + categoryOrder + Category.entries).distinct().forEach { category ->
            ChoiceChip(
                text = stringResource(categoryName(category)),
                selected = category == form.category,
                onSelectedChange = { form.category = category },
                onlyOne = true,
            )
        }
    }
    val note = stringResource(Res.string.shopping_list_item_note)
    PanelLabel(note)
    PanelTextField(
        state = form.note,
        label = note,
        placeholder = stringResource(Res.string.shopping_list_item_panel_add_note),
        maxLength = ITEM_NOTE_MAX_LENGTH,
    )
}

/** How many, typed or stepped, and what is wrong with it. */
@Composable
internal fun QuantityField(form: ItemForm) {
    val language = quantityLanguage()
    val quantity = form.quantity.text.toString()

    fun stepTo(amount: String?): (() -> Unit)? = amount?.let { { form.quantity.setTextAndPlaceCursorAtEnd(it) } }
    QuantityRow(
        label = stringResource(Res.string.shopping_list_item_quantity),
        icon = Res.drawable.ic_shopping_basket,
        state = form.quantity,
        onLess = stepTo(steppedQuantity(quantity, -1.0, language)),
        onMore = stepTo(steppedQuantity(quantity, 1.0, language)),
    )
    if (parseQuantity(quantity) == null) PanelText(stringResource(Res.string.shopping_list_item_quantity_invalid))
}

/** The quantity's unit, or none, as chips. */
@Composable
internal fun UnitField(form: ItemForm) {
    PanelLabel(stringResource(Res.string.shopping_list_item_unit))
    ChipRow {
        (listOf<ItemUnit?>(form.opened.unit, null) + ItemUnit.entries).distinct().forEach { unit ->
            ChoiceChip(
                text = stringResource(unit?.let(::unitName) ?: Res.string.shopping_list_item_no_unit),
                selected = unit == form.unit,
                onSelectedChange = { form.unit = unit },
                onlyOne = true,
            )
        }
    }
}
