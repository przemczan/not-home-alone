package com.nothomealone.shoppinglist.ui

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_archive
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.mobile_newer_app_date
import com.nothomealone.resources.mobile_notifications_day_and_month
import com.nothomealone.resources.shopping_list_history_screen_item_count
import com.nothomealone.resources.shopping_list_screens_archived
import com.nothomealone.resources.shopping_list_screens_archived_on
import com.nothomealone.resources.shopping_list_screens_bought_of
import com.nothomealone.resources.shopping_list_screens_everything_bought
import com.nothomealone.resources.shopping_list_screens_nothing_on_it
import com.nothomealone.resources.shopping_list_screens_private_status
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.today.monthName
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.ProgressRing
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Clock
import kotlin.time.Instant

/** A current list: how much of it is bought, and a lock on one only the member sees. */
@Composable
internal fun ListRow(
    list: ShoppingList,
    onOpen: () -> Unit,
    onOptions: () -> Unit,
) {
    val all = list.openItemCount + list.boughtItemCount
    val status =
        when {
            all == 0 -> stringResource(Res.string.shopping_list_screens_nothing_on_it)
            list.openItemCount == 0 -> stringResource(Res.string.shopping_list_screens_everything_bought)
            else -> stringResource(Res.string.shopping_list_screens_bought_of, list.boughtItemCount.toString(), all.toString())
        }
    ScreenRow(
        title = list.name,
        supporting = if (list.isPrivate) stringResource(Res.string.shopping_list_screens_private_status, status) else status,
        lead = { ProgressRing(left = list.openItemCount, done = list.boughtItemCount) },
        trailing =
            if (list.isPrivate) {
                {
                    Icon(
                        icon = Res.drawable.ic_lock,
                        contentDescription = null,
                        size = NhaSpacing.space4Point5,
                        tint = NhaTheme.colors.mutedForeground,
                    )
                }
            } else {
                null
            },
        onOptions = onOptions,
        onClick = onOpen,
    )
}

/** An archived list: when it was put away and how much is on it. */
@Composable
internal fun ArchivedListRow(
    list: ShoppingList,
    onOpen: () -> Unit,
    onOptions: () -> Unit,
) {
    val items = list.openItemCount + list.boughtItemCount
    ScreenRow(
        title = list.name,
        supporting = "${archivedOn(list)} · ${pluralStringResource(Res.plurals.shopping_list_history_screen_item_count, items, items)}",
        lead = { LeadTile(Res.drawable.ic_archive) },
        onOptions = onOptions,
        onClick = onOpen,
    )
}

/** "Archived 30 August". */
@Composable
internal fun archivedOn(list: ShoppingList): String {
    val at = list.archivedAt ?: return stringResource(Res.string.shopping_list_screens_archived)
    return stringResource(Res.string.shopping_list_screens_archived_on, shoppingDay(at))
}

/** "30 August", with the year when it isn't this one. */
@Composable
internal fun shoppingDay(
    instant: Instant,
    now: Instant = Clock.System.now(),
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
): String {
    val date = instant.toLocalDateTime(timeZone).date
    val month = stringResource(monthName(date.month))
    return if (date.year == now.toLocalDateTime(timeZone).year) {
        stringResource(Res.string.mobile_notifications_day_and_month, date.day.toString(), month)
    } else {
        stringResource(Res.string.mobile_newer_app_date, date.day.toString(), month, date.year.toString())
    }
}
