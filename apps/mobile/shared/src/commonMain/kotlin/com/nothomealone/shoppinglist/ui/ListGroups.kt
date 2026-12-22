package com.nothomealone.shoppinglist.ui

import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.ShownItem

/** One category's items to buy, oldest added first, among them those ticked in this visit, which keep their place. */
data class CategoryGroup(
    val category: Category,
    val items: List<ShownItem>,
) {
    /** How many are still to buy. */
    val left: Int get() = items.count { !it.item.bought }
}

/** A list's items as the list and shopping mode show them (design 6.2, 6.6): to buy by category, then bought. */
data class ListGroups(
    val toBuy: List<CategoryGroup>,
    val bought: List<ShownItem>,
) {
    /** How many are still to buy. */
    val left: Int get() = toBuy.sumOf { it.left }

    /** How many are bought, those ticked in this visit too. */
    val done: Int get() = toBuy.sumOf { it.items.size } - left + bought.size

    val isEmpty: Boolean get() = toBuy.isEmpty() && bought.isEmpty()
}

/**
 * [items] grouped as the web's `groupByCategory`: those to buy under their categories in the family's
 * [order], every category once, any it lacks at the end in their fixed order, empty ones left out; then
 * the bought ones, in the server's order (last bought first). Items in [hidden], bought ones being
 * cleared, are left out. The bought ones in [staying] keep their place among those to buy, so no row moves
 * under the thumb that ticked it.
 */
fun groupItems(
    items: List<ShownItem>,
    order: List<Category>,
    hidden: Set<String> = emptySet(),
    staying: Set<String> = emptySet(),
): ListGroups {
    val shown = items.filterNot { it.item.id in hidden }
    val (bought, toBuy) = shown.partition { it.item.bought && it.item.id !in staying }
    val categories = (order + Category.entries).distinct()
    return ListGroups(
        toBuy =
            categories
                .map { category -> CategoryGroup(category, toBuy.filter { it.item.category == category }.inPlace()) }
                .filter { it.items.isNotEmpty() },
        bought = bought,
    )
}

/** Puts the bought ones back where they were: the server lists them last, and those to buy oldest added first. */
private fun List<ShownItem>.inPlace(): List<ShownItem> =
    if (none { it.item.bought }) this else sortedWith(compareBy({ it.item.addedAt }, { it.item.id }))
