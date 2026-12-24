package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import org.jetbrains.compose.resources.stringResource

/** How a list's next page stands. */
enum class LoadMore { Idle, Loading, Failed }

/** The rest of a [SectionedList] loaded page by page: whether there is more, how loading it stands and does so. */
internal class ListPaging(
    val hasMore: Boolean,
    val loadMore: LoadMore,
    /** What the row that tries again says when a page [LoadMore.Failed]. */
    val failed: String,
    val onLoadMore: () -> Unit,
)

/** Loads the next page once the list's last rows come into view. */
@Composable
internal fun ListPaging.LoadNearEnd(listState: LazyListState) {
    val currentOnLoadMore by rememberUpdatedState(onLoadMore)
    val waits = hasMore && loadMore == LoadMore.Idle
    LaunchedEffect(listState, waits) {
        if (!waits) return@LaunchedEffect
        snapshotFlow {
            val layout = listState.layoutInfo
            val last = layout.visibleItemsInfo.lastOrNull()?.index ?: 0
            layout.totalItemsCount > 0 && last >= layout.totalItemsCount - LOAD_MORE_AHEAD
        }.distinctUntilChanged()
            .filter { it }
            .collect { currentOnLoadMore() }
    }
}

/** The list's foot: a spinner while older rows load, or a row that says they didn't and tries again. */
@Composable
internal fun ListPaging.Foot() {
    when {
        loadMore == LoadMore.Failed -> {
            ScreenRow(
                title = stringResource(Res.string.mobile_states_try_again),
                supporting = failed,
                lead = { LeadTile(Res.drawable.ic_refresh_cw) },
                onClick = onLoadMore,
            )
        }

        hasMore -> {
            Box(modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4), contentAlignment = Alignment.Center) { Spinner() }
        }
    }
}

/** How many rows before the end the next page is asked for. */
private const val LOAD_MORE_AHEAD = 5
