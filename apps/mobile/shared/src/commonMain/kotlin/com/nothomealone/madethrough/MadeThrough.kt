package com.nothomealone.madethrough

import com.nothomealone.api.models.AddShoppingItem201ResponseAddedThrough
import com.nothomealone.api.models.GetShoppingList200ResponseItemsInnerAddedThrough
import com.nothomealone.api.models.GetShoppingList200ResponseItemsInnerChangedThrough

/** A connection an item was added or changed through (docs/integrations/spec.md#what-an-item-was-made-through). */
data class ThroughConnection(
    val id: String,
    /** Its name now, or its last one once it has ended. */
    val name: String,
    /** The member an assistant acts as; null for Home Assistant and other apps, which act as nobody. */
    val memberId: String?,
)

/** The connections an item was added and last changed through; both null for one made directly, or by an older server. */
data class MadeThrough(
    val added: ThroughConnection? = null,
    val changed: ThroughConnection? = null,
) {
    /** After a member changed the item themselves: what it was added through stays for good. */
    fun changedDirectly(): MadeThrough = if (changed == null) this else copy(changed = null)

    companion object {
        /** No connection made it. */
        val Directly = MadeThrough()
    }
}

// The generator makes a class of its own for the field in a list's items; the rest share one.

internal fun madeThroughOf(
    added: AddShoppingItem201ResponseAddedThrough?,
    changed: GetShoppingList200ResponseItemsInnerChangedThrough?,
): MadeThrough = MadeThrough(added?.let { ThroughConnection(it.id, it.name, it.memberId) }, changed?.toThroughConnection())

internal fun madeThroughOf(
    added: GetShoppingList200ResponseItemsInnerAddedThrough?,
    changed: GetShoppingList200ResponseItemsInnerChangedThrough?,
): MadeThrough = MadeThrough(added?.let { ThroughConnection(it.id, it.name, it.memberId) }, changed?.toThroughConnection())

private fun GetShoppingList200ResponseItemsInnerChangedThrough.toThroughConnection() = ThroughConnection(id, name, memberId)
