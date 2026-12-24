package com.nothomealone.shoppinglist.ui

import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.ShownItem

/** One category's items to buy, oldest added first. */
data class CategoryGroup(
    val category: Category,
    val items: List<ShownItem>,
)

/** A list's items as its screen shows them: to buy by category, then bought. */
data class ListGroups(
    val toBuy: List<CategoryGroup>,
    val bought: List<ShownItem>,
) {
    /** How many are still to buy. */
    val left: Int get() = toBuy.sumOf { it.items.size }

    val isEmpty: Boolean get() = toBuy.isEmpty() && bought.isEmpty()
}

/**
 * [items] grouped as the web's `groupByCategory`: those to buy under their categories in the family's
 * [order], every category once, any it lacks at the end in their fixed order, empty ones left out; then
 * the bought ones, in the server's order (last bought first). Items in [hidden], those being deleted, are
 * left out.
 */
fun groupItems(
    items: List<ShownItem>,
    order: List<Category>,
    hidden: Set<String> = emptySet(),
): ListGroups {
    val shown = items.filterNot { it.item.id in hidden }
    val (bought, toBuy) = shown.partition { it.item.bought }
    val categories = (order + Category.entries).distinct()
    return ListGroups(
        toBuy =
            categories
                .map { category -> CategoryGroup(category, toBuy.filter { it.item.category == category }) }
                .filter { it.items.isNotEmpty() },
        bought = bought,
    )
}
