package com.nothomealone.chat

import com.nothomealone.chat.ChatStates.ANNA
import com.nothomealone.chat.ChatStates.JAN
import com.nothomealone.chat.ChatStates.OLA
import com.nothomealone.chat.ChatStates.TOMEK
import com.nothomealone.chat.ChatStates.file
import com.nothomealone.chat.ChatStates.message
import com.nothomealone.chat.ChatStates.photo
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.MessageFileKind
import com.nothomealone.chat.ui.ConversationUiState
import com.nothomealone.data.cache.LoadState

/**
 * General with files in its messages, as design 7.5's pool photos once sent: Anna's three photos with her
 * text, Tomek's video, and Jan's timetable, a PDF. Everything is read and nothing is pinned.
 */
object MessageFilesFixture {
    const val MB = 1024L * 1024

    val photos =
        listOf(
            photo("p1", "IMG_2041.jpg"),
            photo("p2", "IMG_2042.jpg", width = 1200, height = 1600),
            photo("p3", "IMG_2040.jpg"),
        )

    val video =
        photo(
            "v1",
            "VID_2043.mp4",
            width = 1920,
            height = 1080,
            kind = MessageFileKind.Video,
            mediaType = "video/mp4",
            size = 38 * MB,
        )

    val timetable = file("d1", "swimming-timetable.pdf", MessageFileKind.File, "application/pdf", size = 245_760)

    val messages =
        listOf(
            message("a1", TOMEK, "Did anyone take photos at the pool on Saturday?", "2026-12-16T09:20:00Z"),
            message("a2", OLA, "Mama did! Send them please", "2026-12-16T09:22:00Z"),
            message("a3", ANNA, "Pool photos from Saturday", "2026-12-16T09:31:00Z", files = photos),
            message("a4", TOMEK, "", "2026-12-16T09:40:00Z", files = listOf(video)),
            message("a5", JAN, "The pool's new timetable", "2026-12-16T09:45:00Z", files = listOf(timetable)),
        )

    val conversationMessages = ConversationMessages(messages, hasOlder = false)

    fun uiState(): ConversationUiState =
        ConversationFixture.uiState(typing = emptyList()).copy(
            conversation = LoadState.Content(ConversationFixture.general.copy(pinnedCount = 0, firstUnreadMessageId = null), LOADED_AT),
            messages = LoadState.Content(conversationMessages, LOADED_AT),
            pins = emptyList(),
            readPositions = emptyList(),
            newMessagesFrom = null,
        )
}
