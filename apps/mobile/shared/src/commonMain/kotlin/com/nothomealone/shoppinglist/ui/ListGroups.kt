package com.nothomealone.shoppinglist.ui

import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.ShownItem

/** The items to buy of one category, in the server's order. */
data class CategoryGroup(
    val category: Category,
    val items: List<ShownItem>,
)

/** A list's items as the list and shopping mode show them (design 6.2, 6.6): to buy by category, then bought. */
data class ListGroups(
    val toBuy: List<CategoryGroup>,
    val bought: List<ShownItem>,
)

/**
 * [items] grouped as the web's `groupByCategory`: those to buy under their categories in the family's
 * [order], every category once, any it lacks at the end in their fixed order, empty ones left out; then
 * the bought ones, in the server's order (last bought first). Items in [hidden], bought ones being
 * cleared, are left out.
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
