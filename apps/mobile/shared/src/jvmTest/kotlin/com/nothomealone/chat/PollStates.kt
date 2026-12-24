package com.nothomealone.chat

import com.nothomealone.chat.ChatStates.ANNA
import com.nothomealone.chat.ChatStates.JAN
import com.nothomealone.chat.ChatStates.OLA
import com.nothomealone.chat.ChatStates.TOMEK
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.Poll
import com.nothomealone.chat.data.PollCan
import com.nothomealone.chat.data.PollChoice
import com.nothomealone.chat.data.PollKind
import com.nothomealone.chat.data.PollOption
import com.nothomealone.data.cache.LoadState
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime

/** Anna's "Film night?" in General, a poll of days with times, seen by her. */
object PollStates {
    val saturday = PollOption("sat", PollChoice.DayAndTime(LocalDateTime(2026, 12, 26, 18, 0)), listOf(OLA, TOMEK))
    val sunday = PollOption("sun", PollChoice.DayAndTime(LocalDateTime(2026, 12, 27, 17, 0)), listOf(OLA, ANNA, JAN))
    val wednesday = PollOption("wed", PollChoice.DayAndTime(LocalDateTime(2026, 12, 30, 19, 0)), listOf(TOMEK, ANNA))

    val open =
        Poll(
            kind = PollKind.DaysWithTimes,
            several = true,
            options = listOf(saturday, sunday, wednesday),
            closed = false,
            can = PollCan(vote = true, close = true),
        )

    /** Closed, Sunday with the most votes. */
    val closed = open.copy(closed = true, can = PollCan(vote = false, close = false))

    /** Closed, Saturday and Sunday with two votes each. */
    val tie = closed.copy(options = listOf(saturday, sunday.copy(memberIds = listOf(OLA, JAN)), wednesday.copy(memberIds = listOf(TOMEK))))

    /** Closed, of whole days, Saturday chosen. */
    val closedDays =
        closed.copy(
            kind = PollKind.Days,
            options =
                listOf(
                    PollOption("sat", PollChoice.Day(LocalDate(2026, 12, 26)), listOf(OLA)),
                    PollOption("sun", PollChoice.Day(LocalDate(2026, 12, 27)), emptyList()),
                ),
        )

    fun message(poll: Poll): Message = ChatStates.message("p1", ANNA, "Film night?", "2026-12-16T09:20:00Z").copy(poll = poll)

    /** General with the [poll] alone. */
    fun uiState(poll: Poll) =
        ConversationFixture.uiState(typing = emptyList()).copy(
            messages = LoadState.Content(ConversationMessages(listOf(message(poll)), hasOlder = false), LOADED_AT),
            readPositions = emptyList(),
            newMessagesFrom = null,
            newMessagesCount = 0,
        )
}
