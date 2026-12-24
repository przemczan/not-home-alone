package com.nothomealone.shoppinglist.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_star
import com.nothomealone.resources.shopping_list_list_bought
import com.nothomealone.resources.shopping_list_list_screen_add_typed
import com.nothomealone.resources.shopping_list_list_screen_already_on_list
import com.nothomealone.resources.shopping_list_list_screen_no_match
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.data.ShownItem
import com.nothomealone.shoppinglist.data.Suggestion
import com.nothomealone.shoppinglist.data.normaliseName
import com.nothomealone.shoppinglist.data.suggestionsFor
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FOUND_SHOWN
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.NoMatchText
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.ScreenRow
import org.jetbrains.compose.resources.stringResource

/** What matches the text typed in a list's field: the [items] on the list, then the names to add again. */
internal class ItemsFound(
    val items: List<ShownItem>,
    val offers: List<Suggestion>,
)

/**
 * The [items] whose name holds [text], those to buy first, then the family's [suggestions] not waiting to be bought
 * already: one that was bought can be added again. At most [FOUND_SHOWN] in all.
 */
internal fun findItems(
    items: List<ShownItem>,
    suggestions: List<Suggestion>,
    text: String,
): ItemsFound {
    val typed = normaliseName(text)
    val onList = items.filter { normaliseName(it.item.name).contains(typed) }.sortedBy { it.item.bought }.take(FOUND_SHOWN)
    val toBuy = items.filterNot { it.item.bought }.map { normaliseName(it.item.name) }.toSet()
    val offers = suggestionsFor(suggestions, text).filterNot { normaliseName(it.name) in toBuy }
    return ItemsFound(onList, offers.take(FOUND_SHOWN - onList.size))
}

/** Over the field while the member types: what they may mean, then adding what they typed ([onAdd]) when they may. */
@Composable
internal fun itemsFoundPanel(
    title: String,
    find: FindText,
    found: ItemsFound,
    itemRow: @Composable (shown: ShownItem, says: String) -> Unit,
    onAdd: ((NewItem) -> Unit)?,
): DockPanel {
    val text = find.text
    return DockPanel(key = "items-found", title = title, onClose = find::close, keepsTyping = true) {
        found.items.forEach { shown ->
            val says = if (shown.item.bought) Res.string.shopping_list_list_bought else Res.string.shopping_list_list_screen_already_on_list
            // Ticking one here moves it after those to buy.
            key(shown.item.id) { itemRow(shown, stringResource(says)) }
        }
        if (onAdd != null) {
            found.offers.forEach { suggestion -> OfferRow(suggestion, onAdd = { onAdd(newItemOf(suggestion)) }) }
            OptionRow(
                text = stringResource(Res.string.shopping_list_list_screen_add_typed, text),
                icon = Res.drawable.ic_plus,
                onClick = { onAdd(NewItem(text)) },
            )
        } else if (found.items.isEmpty()) {
            NoMatchText(stringResource(Res.string.shopping_list_list_screen_no_match))
        }
    }
}

@Composable
private fun OfferRow(
    suggestion: Suggestion,
    onAdd: () -> Unit,
) {
    ScreenRow(
        title = suggestion.name,
        supporting = stringResource(categoryName(suggestion.category)),
        value = suggestion.lastQuantity?.let { amountText(it, suggestion.unit) }?.ifEmpty { null },
        lead = { LeadTile(if (suggestion.favourite) Res.drawable.ic_star else Res.drawable.ic_history) },
        onClick = onAdd,
    )
}
