package com.nothomealone.shoppinglist.ui

import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.DEFAULT_QUANTITY
import com.nothomealone.shoppinglist.data.FieldChange
import com.nothomealone.shoppinglist.data.ItemChanges
import com.nothomealone.shoppinglist.data.ItemUnit
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.data.ShoppingItem
import com.nothomealone.shoppinglist.data.Suggestion
import kotlin.math.roundToLong

/** The contracts' `ITEM_NAME_MAX_LENGTH`. */
internal const val ITEM_NAME_MAX_LENGTH = 120

/** The contracts' `ITEM_NOTE_MAX_LENGTH`. */
internal const val ITEM_NOTE_MAX_LENGTH = 500

/** The contracts' `QUANTITY_MAX`. */
private const val QUANTITY_MAX = 9999.0

/** The contracts' `QUANTITY_DECIMAL_PLACES`, and the thousandths a quantity is rounded to. */
private const val QUANTITY_DECIMALS = 3
private const val QUANTITY_SCALE = 1000

/** The languages that write a decimal comma. */
private val decimalCommaLanguages = setOf("pl")

private val quantityPattern = Regex("""^\d+([.,]\d{1,3})?$""")

/** A quantity as [language] writes it, as the web's `formatQuantity`: 0.5 is "0,5" in Polish, 2.0 is "2". */
fun formatQuantity(
    quantity: Double,
    language: String,
): String {
    val thousandths = (quantity * QUANTITY_SCALE).roundToLong()
    val whole = thousandths / QUANTITY_SCALE
    val fraction = thousandths % QUANTITY_SCALE
    if (fraction == 0L) return whole.toString()
    val separator = if (language in decimalCommaLanguages) ',' else '.'
    return "$whole$separator${fraction.toString().padStart(QUANTITY_DECIMALS, '0').trimEnd('0')}"
}

/** A quantity typed either language's way ("0.5" or "0,5"): above 0, at most 9999, with up to 3 decimals; else null. */
fun parseQuantity(text: String): Double? {
    val trimmed = text.trim()
    if (!quantityPattern.matches(trimmed)) return null
    val value = trimmed.replace(',', '.').toDouble()
    return value.takeIf { it > 0 && it <= QUANTITY_MAX }
}

/** The quantity [text] with [step] added, as [language] writes it; null where [text] isn't one, or nothing is left or allowed. */
fun steppedQuantity(
    text: String,
    step: Double,
    language: String,
): String? = parseQuantity(text)?.let { formatQuantity(it + step, language) }?.takeIf { parseQuantity(it) != null }

/** An item's fields as its form holds them while typed (design 6.4): the quantity stays text until read. */
data class ItemDraft(
    val name: String,
    val quantity: String,
    val unit: ItemUnit?,
    val category: Category,
    val note: String,
) {
    /** The fields as the server takes them, or null without a name or with a quantity that isn't one. */
    fun read(): ItemFields? {
        val trimmed = name.trim()
        val parsed = parseQuantity(quantity)
        if (trimmed.isEmpty() || parsed == null) return null
        return ItemFields(trimmed, parsed, unit, category, note.trim().ifEmpty { null })
    }

    companion object {
        /** A new item's fields: [name] as typed so far, and the server's defaults. */
        fun new(
            name: String,
            language: String,
        ) = ItemDraft(name.trim(), formatQuantity(DEFAULT_QUANTITY, language), unit = null, Category.Default, note = "")

        /** [item]'s fields as they are now. */
        fun of(
            item: ShoppingItem,
            language: String,
        ) = ItemDraft(item.name, formatQuantity(item.quantity, language), item.unit, item.category, item.note.orEmpty())
    }
}

/** An item's fields, read from an [ItemDraft]: the name trimmed, and an empty note none. */
data class ItemFields(
    val name: String,
    val quantity: Double,
    val unit: ItemUnit?,
    val category: Category,
    val note: String?,
)

/** Only what [fields] change of [item], as the web's `changesOf`: empty when nothing; a cleared unit or note is set to null. */
fun changesOf(
    item: ShoppingItem,
    fields: ItemFields,
): ItemChanges =
    ItemChanges(
        name = changeOf(item.name, fields.name),
        quantity = changeOf(item.quantity, fields.quantity),
        unit = changeOf(item.unit, fields.unit),
        category = changeOf(item.category, fields.category),
        note = changeOf(item.note, fields.note),
    )

private fun <T> changeOf(
    current: T,
    wanted: T,
): FieldChange<T> = if (current == wanted) FieldChange.Unchanged else FieldChange.Set(wanted)

/** A new item of [fields], giving only those that differ from the server's defaults, as the web's `newItemOf`. */
fun newItemOf(fields: ItemFields): NewItem =
    NewItem(
        name = fields.name,
        quantity = fields.quantity.takeIf { it != DEFAULT_QUANTITY },
        unit = fields.unit,
        category = fields.category.takeIf { it != Category.Default },
        note = fields.note,
    )

/** The item a tapped suggestion adds at once (design 6.3): its name, category and unit, and its last quantity. */
fun newItemOf(suggestion: Suggestion): NewItem =
    NewItem(name = suggestion.name, quantity = suggestion.lastQuantity, unit = suggestion.unit, category = suggestion.category)
