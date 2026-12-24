package com.nothomealone.chat.ui.search

import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.ui.MemberLead
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_screens_messages_load_failed_title
import com.nothomealone.resources.ic_user
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.mentions.plainMessageText

/**
 * The messages [found] as rows in a screen's list, each drawn by [row], loading the next page as its end comes into
 * view; one that failed waits for "Try again". [onLoadMore] is [PagedSearch.loadMore].
 */
internal fun LazyListScope.foundMessages(
    found: PagedSearchState.Found<Message>,
    onLoadMore: () -> Unit,
    row: @Composable (Message) -> Unit,
) {
    items(found.items, key = { "message-${it.id}" }) { row(it) }
    nextPage("messages", found.nextPage, Res.string.chat_screens_messages_load_failed_title, onLoadMore)
}

/**
 * A message a search for [query] found: its author, with the chat it is in when the search spans several ([chatName]),
 * [time], and the message from around what was found, marked. [author] is null for someone no longer known.
 */
@Composable
internal fun FoundMessageRow(
    message: Message,
    query: String,
    author: Member?,
    nameOf: (memberId: String) -> String,
    time: String,
    onOpen: () -> Unit,
    chatName: String? = null,
) {
    val excerpt = remember(message.text, query, nameOf) { excerptOf(plainMessageText(message.text, nameOf), query) }
    val name = nameOf(message.authorId).replaceFirstChar { it.titlecase() }
    ScreenRow(
        title = if (chatName == null) name else "$name · $chatName",
        supporting = excerpt.text,
        supportingMarks = excerpt.marks,
        value = time,
        lead = { if (author != null) MemberLead(author) else LeadTile(Res.drawable.ic_user) },
        onClick = onOpen,
    )
}
