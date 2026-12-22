package com.nothomealone.chat.ui.search

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_screens_try_again
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.theme.NhaSpacing
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/**
 * After the rows of a list, loads its [next] page as this comes into view; one that failed says [failed] and waits
 * for "Try again". [key] tells the list from others on the same screen.
 */
internal fun LazyListScope.nextPage(
    key: String,
    next: NextPage,
    failed: StringResource,
    onLoadMore: () -> Unit,
) {
    when (next) {
        NextPage.None -> {}

        is NextPage.Failed -> {
            item(key = "$key-more-failed") {
                OptionRow(
                    text = stringResource(Res.string.chat_screens_try_again),
                    icon = Res.drawable.ic_refresh_cw,
                    supporting = stringResource(failed),
                    onClick = onLoadMore,
                )
            }
        }

        is NextPage.Waiting, is NextPage.Loading -> {
            item(key = "$key-more") {
                LaunchedEffect(next) { onLoadMore() }
                Box(modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4), contentAlignment = Alignment.Center) { Spinner() }
            }
        }
    }
}
