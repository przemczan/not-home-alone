package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.shopping_list_list_new_badge
import com.nothomealone.resources.shopping_list_list_saving
import com.nothomealone.resources.shopping_list_list_screen_mark_bought
import com.nothomealone.resources.shopping_list_list_screen_mark_to_buy
import com.nothomealone.resources.shopping_list_offline_waiting
import com.nothomealone.shoppinglist.data.ShownItem
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BadgeTone
import com.nothomealone.ui.components.Checkbox
import com.nothomealone.ui.components.CheckboxShape
import com.nothomealone.ui.components.RowEmphasis
import com.nothomealone.ui.components.RowSwipe
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.theme.minimumTouchTarget
import org.jetbrains.compose.resources.stringResource

/** What an [ItemRow] does: its circle and a swipe tick the item, a tap opens it, and holding it opens its options. */
internal class ItemRowActions(
    val onSetBought: (Boolean) -> Unit,
    val onOpen: () -> Unit,
    val onOptions: (() -> Unit)? = null,
)

/**
 * An item's row, in the list, in shopping mode ([large], with the amount before the note) and over the field while
 * finding, where [says] replaces its second line. The circle is dashed while a change waits to be sent, a spinner
 * while its tick is being saved, and off unless the member [mayTick]. One another member added since shopping mode
 * opened [isNew].
 */
@Composable
internal fun ItemRow(
    shown: ShownItem,
    mayTick: Boolean,
    actions: ItemRowActions,
    large: Boolean = false,
    isNew: Boolean = false,
    says: String? = null,
) {
    val item = shown.item
    val amount = amountText(item.quantity, item.unit).ifEmpty { null }
    val waiting = if (shown.waiting) stringResource(Res.string.shopping_list_offline_waiting) else null
    val details = listOfNotNull(amount.takeIf { large }, item.note, waiting).joinToString(" · ").ifEmpty { null }
    ScreenRow(
        title = item.name,
        supporting = says ?: details,
        value = amount.takeUnless { large },
        lead = { ItemCircle(shown, mayTick, large, actions.onSetBought) },
        trailing =
            if (isNew) {
                { Badge(text = stringResource(Res.string.shopping_list_list_new_badge), tone = BadgeTone.Accent) }
            } else {
                null
            },
        emphasis = if (item.bought) RowEmphasis.Done else RowEmphasis.Plain,
        swipe =
            if (mayTick && !shown.saving) {
                RowSwipe(
                    label =
                        stringResource(
                            if (item.bought) {
                                Res.string.shopping_list_list_screen_mark_to_buy
                            } else {
                                Res.string.shopping_list_list_screen_mark_bought
                            },
                        ),
                    icon = Res.drawable.ic_check,
                    onSwipe = { actions.onSetBought(!item.bought) },
                )
            } else {
                null
            },
        large = large,
        onOptions = actions.onOptions,
        onClick = actions.onOpen,
    )
}

@Composable
private fun ItemCircle(
    shown: ShownItem,
    mayTick: Boolean,
    large: Boolean,
    onSetBought: (Boolean) -> Unit,
) {
    val item = shown.item
    if (shown.saving) {
        Box(modifier = Modifier.minimumTouchTarget(), contentAlignment = Alignment.Center) {
            Spinner(contentDescription = stringResource(Res.string.shopping_list_list_saving, item.name))
        }
    } else {
        Checkbox(
            checked = item.bought,
            onCheckedChange = onSetBought,
            label = item.name,
            shape = CheckboxShape.Round,
            queued = shown.waiting,
            enabled = mayTick,
            showLabel = false,
            large = large,
        )
    }
}
