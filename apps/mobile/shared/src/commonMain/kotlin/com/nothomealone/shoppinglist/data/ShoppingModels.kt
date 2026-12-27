package com.nothomealone.shoppinglist.data

import com.nothomealone.madethrough.MadeThrough
import kotlin.time.Instant

/** An item's category (shopping-list 0002), by the server's key; lists group items to buy by the family's order of them. */
enum class Category(
    val key: String,
) {
    Produce("produce"),
    Dairy("dairy"),
    MeatSeafood("meat-seafood"),
    Bakery("bakery"),
    Frozen("frozen"),
    Pantry("pantry"),
    Beverages("beverages"),
    Snacks("snacks"),
    Household("household"),
    PersonalCare("personal-care"),
    Other("other"),
    ;

    companion object {
        /** A new item's category when none is given. */
        val Default = Other

        fun of(key: String): Category = entries.firstOrNull { it.key == key } ?: Default
    }
}

/** The unit of an item's quantity (shopping-list 0002), by the server's key. */
enum class ItemUnit(
    val key: String,
) {
    Pieces("pieces"),
    Pack("pack"),
    Bag("bag"),
    Can("can"),
    Bottle("bottle"),
    Jar("jar"),
    Grams("g"),
    Decagrams("dag"),
    Kilograms("kg"),
    Millilitres("ml"),
    Litres("l"),
    ;

    companion object {
        fun of(key: String?): ItemUnit? = entries.firstOrNull { it.key == key }
    }
}

/** A new item's quantity when none is given. */
const val DEFAULT_QUANTITY: Double = 1.0

/** A list as the lists screen shows it. */
data class ShoppingList(
    val id: String,
    val name: String,
    val ownerId: String,
    val createdAt: Instant,
    val openItemCount: Int,
    val boughtItemCount: Int,
    val isPrivate: Boolean,
    val archivedAt: Instant?,
    val pinned: Boolean,
) {
    val archived: Boolean get() = archivedAt != null
}

/** An item of a list; bought once [boughtBy] is set. */
data class ShoppingItem(
    val id: String,
    val name: String,
    val quantity: Double,
    val unit: ItemUnit?,
    val category: Category,
    val note: String?,
    val addedBy: String,
    val addedAt: Instant,
    val boughtBy: String?,
    val boughtAt: Instant?,
    val madeThrough: MadeThrough = MadeThrough.Directly,
) {
    val bought: Boolean get() = boughtBy != null
}

/** One list with its items, as the server orders them: not bought first, then bought, last bought first. */
data class ListDetails(
    val list: ShoppingList,
    val items: List<ShoppingItem>,
)

/** An item as shown: the server's, with the member's changes not yet loaded back from it on top ([shownList]). */
data class ShownItem(
    val item: ShoppingItem,
    /** Whether a change of this member to it still waits to be sent: the dashed checkbox and the clock. */
    val waiting: Boolean,
    /** Whether the member's tick or untick of it is being saved: a spinner in place of the checkbox, the item where it was. */
    val saving: Boolean = false,
)

/** A list as shown, its items in the server's order with the waiting changes placed in it ([shownList]). */
data class ShownList(
    val list: ShoppingList,
    val items: List<ShownItem>,
)

/** One list's screen data: the list as shown, and whether it came from the phone's copy, with no signal. */
data class ListScreenData(
    val shown: ShownList,
    val fromOfflineCopy: Boolean,
)

/** The family's lists, and whether they came from the phone's copy. */
data class ListsScreenData(
    val lists: List<ShoppingList>,
    val fromOfflineCopy: Boolean,
)

/** A new item's fields; those left null take their defaults. */
data class NewItem(
    val name: String,
    val quantity: Double? = null,
    val unit: ItemUnit? = null,
    val category: Category? = null,
    val note: String? = null,
)

/**
 * The fields an edit changes, each on its own; a field left [FieldChange.Unchanged] stays as it is, and a unit or
 * note set to null is cleared.
 */
data class ItemChanges(
    val name: FieldChange<String> = FieldChange.Unchanged,
    val quantity: FieldChange<Double> = FieldChange.Unchanged,
    val unit: FieldChange<ItemUnit?> = FieldChange.Unchanged,
    val category: FieldChange<Category> = FieldChange.Unchanged,
    val note: FieldChange<String?> = FieldChange.Unchanged,
) {
    val isEmpty: Boolean
        get() = listOf(name, quantity, unit, category, note).all { it is FieldChange.Unchanged }
}

/** One field of an [ItemChanges]: left as it is, or set to a value, which may be null to clear it. */
sealed interface FieldChange<out T> {
    data object Unchanged : FieldChange<Nothing>

    data class Set<out T>(
        val value: T,
    ) : FieldChange<T>
}

/** The value of [this], or [current] when it is unchanged. */
fun <T> FieldChange<T>.or(current: T): T = if (this is FieldChange.Set) value else current

/** A name suggested while adding an item (shopping-list 0003): a favourite, a history entry, or both. */
data class Suggestion(
    val name: String,
    val historyId: String?,
    val favouriteId: String?,
    val category: Category,
    val unit: ItemUnit?,
    val lastQuantity: Double?,
    val timesBought: Int,
    val lastBoughtAt: Instant?,
) {
    val favourite: Boolean get() = favouriteId != null
}

/** An offline change the server refused, or that was too old to send: named in the notice until dismissed. */
data class DroppedChange(
    val changeId: String,
    val itemName: String,
)

/** What the outbox's sending looks like to the screens. */
sealed interface OutboxSending {
    /** Nothing is being sent. */
    data object Idle : OutboxSending

    /** [count] changes are going out now: "Sending {{count}} changes…". */
    data class Sending(
        val count: Int,
    ) : OutboxSending
}
