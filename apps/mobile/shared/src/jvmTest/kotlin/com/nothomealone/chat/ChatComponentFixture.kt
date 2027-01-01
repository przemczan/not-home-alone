package com.nothomealone.chat

import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageCan
import com.nothomealone.links.ResolvedLink
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.members.SamplePerson
import kotlin.time.Instant

/** Members and messages for the chat components' tests. */
object ChatComponentFixture {
    const val ANNA = "0b8e4c1a-5f2d-4c3b-9a1e-7d6f5e4c3b2a"
    const val TOMEK = "1c9f5d2b-6a3e-4d4c-8b2f-8e7a6f5d4c3b"
    const val TOSIA = "2d0a6e3c-7b4f-4e5d-9c3a-9f8b7a6e5d4c"
    const val JAN = "3e1b7f4d-8c5a-4f6e-8d4b-0a9c8b7f6e5d"

    val anna = SamplePerson.Anna.member(ANNA, displayName = "Anna Kowalska")
    val tomek = SamplePerson.Tomek.member(TOMEK)
    val tosia = Member(TOSIA, "Tosia Nowak", "red", avatarUrl = null, state = MemberState.Active)
    val jan = SamplePerson.Jan.member(JAN)
    val members = listOf(anna, tomek, tosia, jan)

    fun nameOf(memberId: String): String = members.first { it.id == memberId }.displayName

    fun message(
        text: String,
        authorId: String = TOMEK,
        id: String = "m1",
        link: ResolvedLink? = null,
    ) = Message(
        id = id,
        conversationId = "c1",
        authorId = authorId,
        text = text,
        files = emptyList(),
        link = link,
        createdAt = Instant.parse("2026-12-16T08:03:00Z"),
        editedAt = null,
        deletedAt = null,
        replyTo = null,
        mentionIds = emptyList(),
        reactions = emptyList(),
        pinned = null,
        can = MessageCan(edit = false, delete = false, reply = true, react = true, pin = false),
    )
}
