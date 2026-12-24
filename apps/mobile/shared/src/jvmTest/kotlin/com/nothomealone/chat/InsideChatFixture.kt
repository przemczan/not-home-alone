package com.nothomealone.chat

import com.nothomealone.chat.ChatStates.ANNA
import com.nothomealone.chat.ChatStates.JAN
import com.nothomealone.chat.ChatStates.OLA
import com.nothomealone.chat.ChatStates.PARENTS
import com.nothomealone.chat.ChatStates.TOMEK
import com.nothomealone.chat.ChatStates.message
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationFile
import com.nothomealone.chat.data.ConversationKind
import com.nothomealone.chat.data.MessageFile
import com.nothomealone.chat.data.MessageFileKind
import com.nothomealone.chat.data.Pin
import com.nothomealone.chat.data.PinMark
import com.nothomealone.chat.ui.ChatAbout
import com.nothomealone.chat.ui.search.NextPage
import com.nothomealone.chat.ui.search.PagedSearchState
import com.nothomealone.data.cache.LoadState
import kotlinx.coroutines.flow.first
import kotlin.time.Instant

/** What the screens inside a chat show, seen by Anna: its files, its pinned messages and its members. */
internal object InsideChatFixture {
    val general = about(ConversationFixture.general)

    val parents = about(ChatStates.conversations.first { it.id == PARENTS })

    val birthday =
        about(
            ChatStates.conversation(
                id = PARENTS,
                kind = ConversationKind.PrivateRoom,
                name = "Jan's birthday",
                memberIds = listOf(TOMEK, OLA, ANNA),
                createdBy = TOMEK,
                can = ChatStates.all,
            ),
        )

    private val busyNames =
        listOf("Ewa", "Hania", "Marek", "Piotr", "Zosia", "Łukasz", "Basia", "Kuba", "Maja", "Staś", "Wojtek", "Iga", "Olek")

    val busy =
        busyNames
            .mapIndexed {
                index,
                name,
                ->
                ChatStates.member("busy-$index", name, listOf("violet", "blue", "red")[index % 3])
            }.let { people ->
                val room =
                    ChatStates.conversation(
                        id = PARENTS,
                        kind = ConversationKind.PrivateRoom,
                        name = "Grandma's 80th",
                        memberIds = listOf(ANNA) + people.map { it.id },
                        can = ChatStates.all,
                    )
                ChatAbout(LoadState.Content(room, LOADED_AT), LoadState.Content(ChatStates.members + people, LOADED_AT), ANNA)
            }

    fun about(
        conversation: Conversation,
        offline: Boolean = false,
    ) = ChatAbout(LoadState.Content(conversation, LOADED_AT), LoadState.Content(ChatStates.members, LOADED_AT), ANNA, offline)

    private fun sent(
        file: MessageFile,
        authorId: String,
        at: String,
    ) = ConversationFile(file, messageId = "of-${file.id}", authorId = authorId, sentAt = Instant.parse(at))

    /** The first page of 45: a video among them, and a photo the server made no copies of. */
    val photos =
        List(50) { index ->
            val file =
                when (index) {
                    2 -> ChatStates.photo("p2", "VID_2043.mp4", kind = MessageFileKind.Video, mediaType = "video/mp4")
                    4 -> ChatStates.file("p4", "IMG_2044.heic", mediaType = "image/heic")
                    else -> ChatStates.photo("p$index", "IMG_${2041 + index}.jpg")
                }
            sent(file, OLA, "2026-12-16T09:00:00Z")
        }.take(45)

    val others =
        listOf(
            sent(
                ChatStates.file("d1", "Room and catering.pdf", MessageFileKind.File, "application/pdf", 2_516_582),
                OLA,
                "2026-12-15T10:00:00Z",
            ),
            sent(
                ChatStates.file("d2", "Swimming timetable.xlsx", MessageFileKind.File, "application/vnd.ms-excel", 38_912),
                TOMEK,
                "2026-12-04T10:00:00Z",
            ),
            sent(ChatStates.file("d3", "Song for Ola.m4a", MessageFileKind.Audio, "audio/mp4", 5_452_595), JAN, "2026-12-01T10:00:00Z"),
        )

    fun <T> found(
        items: List<T>,
        query: String = "",
        total: Int = items.size,
        nextPage: NextPage = NextPage.None,
    ) = PagedSearchState.Found(query, items, total, nextPage)

    val foundMessages =
        listOf(
            message("s1", TOMEK, "The old bike is hidden behind the boxes in the garage", "2026-12-14T18:00:00Z"),
            message("s2", ANNA, "The garage key is on the hook", "2026-12-13T09:00:00Z"),
            message("s3", JAN, "Is the garage open?", "2026-10-02T15:00:00Z"),
        )

    val foundFile =
        sent(
            ChatStates.file("d4", "Garage insurance.pdf", MessageFileKind.File, "application/pdf", 1_258_291),
            TOMEK,
            "2026-03-03T10:00:00Z",
        )

    private fun pin(
        id: String,
        authorId: String,
        text: String,
        at: String,
        files: List<MessageFile> = emptyList(),
    ): Pin {
        val sentAt = Instant.parse(at)
        return Pin(message(id, authorId, text, at, files = files, pinned = PinMark(ANNA, sentAt)), pinnedBy = ANNA, pinnedAt = sentAt)
    }

    val pins =
        listOf(
            pin("i1", TOMEK, "The list for the weekend is up", "2026-12-13T09:00:00Z"),
            pin("i2", ANNA, "Wi-Fi for guests: Kwiatowa-Guest, the password is on the fridge", "2026-12-08T10:00:00Z"),
            pin("i3", OLA, "", "2026-12-04T10:00:00Z", files = listOf(ChatStates.photo("p1", "map.jpg"), others[0].file)),
            pin("i4", JAN, "My door code is 1408", "2026-12-02T10:00:00Z"),
        )
}
