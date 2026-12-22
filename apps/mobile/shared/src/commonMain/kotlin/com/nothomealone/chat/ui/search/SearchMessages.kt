package com.nothomealone.chat.ui.search

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_screens_load_failed_text
import com.nothomealone.resources.chat_screens_messages_load_failed_title
import com.nothomealone.resources.chat_screens_nothing_with
import com.nothomealone.resources.chat_screens_nothing_with_text
import com.nothomealone.resources.chat_screens_search_start
import com.nothomealone.resources.chat_screens_search_start_text
import com.nothomealone.resources.ic_search
import com.nothomealone.ui.components.ScreenMessage
import org.jetbrains.compose.resources.stringResource

/** Before anything is typed: what a search of messages looks through. */
@Composable
internal fun SearchStart(padding: PaddingValues) =
    ScreenMessage(
        icon = Res.drawable.ic_search,
        title = stringResource(Res.string.chat_screens_search_start),
        text = stringResource(Res.string.chat_screens_search_start_text),
        padding = padding,
    )

/** Nothing matches [query], which stays in the dock's field to be fixed. */
@Composable
internal fun NothingFound(
    query: String,
    padding: PaddingValues,
) = ScreenMessage(
    icon = Res.drawable.ic_search,
    title = stringResource(Res.string.chat_screens_nothing_with, query),
    text = stringResource(Res.string.chat_screens_nothing_with_text),
    padding = padding,
)

/** The search failed: "Try again" is in the dock. */
@Composable
internal fun SearchFailed(padding: PaddingValues) =
    ScreenMessage(
        icon = Res.drawable.ic_search,
        title = stringResource(Res.string.chat_screens_messages_load_failed_title),
        text = stringResource(Res.string.chat_screens_load_failed_text),
        padding = padding,
    )
