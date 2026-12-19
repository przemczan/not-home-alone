package com.nothomealone.chat

import com.nothomealone.chat.ChatStates.ANNA
import com.nothomealone.chat.ChatStates.JAN
import com.nothomealone.chat.ChatStates.OLA
import com.nothomealone.chat.ChatStates.TOMEK
import com.nothomealone.chat.ChatStates.message
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.Pin
import com.nothomealone.chat.data.PinMark
import com.nothomealone.chat.data.ReplyQuote
import com.nothomealone.chat.ui.ConversationUiState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.LinkedModule
import com.nothomealone.links.ResolvedLink
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_notebook_pen
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.resources.mobile_shell_tabs_shopping
import com.nothomealone.resources.notes_name
import kotlin.time.Instant

/**
 * General with links in its messages, in each of a link's three states: Anna's note with her text, Tomek's
 * shopping list alone and pinned, a reply quoting it, a link into a switched-off module and one Ola can't
 * open. Everything is read.
 */
object MessageLinksFixture {
    /** The modules as the shell provides them from their entries, so the cards show their names and icons. */
    val linkedModules =
        mapOf(
            ModuleKeys.NOTES to LinkedModule(Res.string.notes_name, Res.drawable.ic_notebook_pen),
            ModuleKeys.SHOPPING_LIST to LinkedModule(Res.string.mobile_shell_tabs_shopping, Res.drawable.ic_shopping_cart),
        )

    val note = ResolvedLink.Available(ModuleKeys.NOTES, "n1", "Pool bag checklist", "/notes/n1")
    val shoppingList = ResolvedLink.Available(ModuleKeys.SHOPPING_LIST, "s1", "Weekend groceries", "/shopping-list/s1")
    val switchedOff = ResolvedLink.SwitchedOff(ModuleKeys.SHOPPING_LIST)
    val notAvailable = ResolvedLink.NotAvailable(ModuleKeys.NOTES)

    private val pinnedAt = Instant.parse("2026-12-16T09:50:00Z")

    val messages =
        listOf(
            message("l1", ANNA, "Here's what to pack for Saturday", "2026-12-16T09:31:00Z", link = note),
            message("l2", TOMEK, "", "2026-12-16T09:40:00Z", link = shoppingList, pinned = PinMark(ANNA, pinnedAt)),
            message(
                "l3",
                JAN,
                "I'll take the car",
                "2026-12-16T09:42:00Z",
                replyTo = ReplyQuote("l2", TOMEK, "", fileCount = 0, firstFileName = null, link = shoppingList, deleted = false),
            ),
            message("l4", OLA, "", "2026-12-16T09:45:00Z", link = switchedOff),
            message("l5", OLA, "Mine is private", "2026-12-16T09:46:00Z", link = notAvailable),
        )

    fun uiState(): ConversationUiState =
        ConversationFixture.uiState(typing = emptyList()).copy(
            conversation = LoadState.Content(ConversationFixture.general.copy(pinnedCount = 1, firstUnreadMessageId = null), LOADED_AT),
            messages = LoadState.Content(ConversationMessages(messages, hasOlder = false), LOADED_AT),
            pins = listOf(Pin(messages[1], pinnedBy = ANNA, pinnedAt = pinnedAt)),
            readPositions = emptyList(),
            newMessagesFrom = null,
        )
}
