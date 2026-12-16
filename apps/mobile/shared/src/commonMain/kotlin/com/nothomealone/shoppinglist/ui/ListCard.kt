package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_pin
import com.nothomealone.resources.shopping_list_list_menu_label
import com.nothomealone.resources.shopping_list_lists_bought_count
import com.nothomealone.resources.shopping_list_lists_open_item_count
import com.nothomealone.resources.shopping_list_lists_pinned
import com.nothomealone.resources.shopping_list_lists_private
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ProgressBar
import com.nothomealone.ui.components.PullToRefresh
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * A list's card (design 6.1): its name, a pin and a Private mark where they apply, the items still to buy
 * and how many are bought, and a bar for how much of the list is bought. A tap calls [onOpen]; a
 * long-press calls [onLongPress], when given, for the list's actions.
 */
@Composable
internal fun ListCard(
    list: ShoppingList,
    onOpen: () -> Unit,
    onLongPress: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val toBuy = pluralStringResource(Res.plurals.shopping_list_lists_open_item_count, list.openItemCount, list.openItemCount)
    val summary =
        if (list.boughtItemCount > 0) {
            "$toBuy · ${pluralStringResource(Res.plurals.shopping_list_lists_bought_count, list.boughtItemCount, list.boughtItemCount)}"
        } else {
            toBuy
        }
    Card(
        modifier = modifier.fillMaxWidth(),
        onClick = onOpen,
        onLongClick = onLongPress,
        onLongClickLabel = stringResource(Res.string.shopping_list_list_menu_label),
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space3Point5),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = list.name,
                    style = NhaTheme.typography.body,
                    fontWeight = NhaFontWeight.weightSemibold,
                    color = colors.foreground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                if (list.pinned) {
                    Icon(
                        icon = Res.drawable.ic_pin,
                        contentDescription = stringResource(Res.string.shopping_list_lists_pinned),
                        size = NhaSpacing.space4,
                        tint = colors.subtleForeground,
                    )
                }
                if (list.isPrivate) Badge(text = stringResource(Res.string.shopping_list_lists_private), icon = Res.drawable.ic_lock)
            }
            Text(text = summary, style = NhaTheme.typography.bodySm, color = colors.mutedForeground)
            ProgressBar(progress = boughtShare(list), modifier = Modifier.padding(top = NhaSpacing.space2Point5))
        }
    }
}

/** How much of [list] is bought, 0 to 1; an empty list has nothing bought. */
internal fun boughtShare(list: ShoppingList): Float {
    val total = list.openItemCount + list.boughtItemCount
    return if (total == 0) 0f else list.boughtItemCount.toFloat() / total
}

/** Pull to refresh over a list of lists: [onRefresh] loads them again while the handle spins. */
@Composable
internal fun RefreshableLists(
    onRefresh: suspend () -> Unit,
    content: @Composable () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }
    PullToRefresh(
        refreshing = refreshing,
        onRefresh = {
            scope.launch {
                refreshing = true
                try {
                    onRefresh()
                } finally {
                    refreshing = false
                }
            }
        },
        modifier = Modifier.fillMaxWidth(),
        content = content,
    )
}
