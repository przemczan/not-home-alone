package com.nothomealone.chat.data

import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime

/** The limits of a poll, as the server's (packages/contracts/src/chat/polls.ts). */
object PollLimits {
    const val QUESTION_MAX_LENGTH: Int = 120
    const val OPTIONS_MIN: Int = 2
    const val OPTIONS_MAX: Int = 10
    const val OPTION_MAX_LENGTH: Int = 80
}

/** What a poll's options are, one kind a poll. */
enum class PollKind { Text, Days, DaysWithTimes }

/** What one option stands for; days and times are on the family's clock. */
sealed interface PollChoice {
    data class Words(
        val text: String,
    ) : PollChoice

    data class Day(
        val date: LocalDate,
    ) : PollChoice

    data class DayAndTime(
        val clock: LocalDateTime,
    ) : PollChoice
}

/** One option, and who voted for it in the order they did; a removed member's vote stays. */
data class PollOption(
    val id: String,
    val choice: PollChoice,
    val memberIds: List<String>,
)

/** What the member may do with a poll now, as the server tells it. */
data class PollCan(
    val vote: Boolean,
    val close: Boolean,
)

/** A message's poll, whose question is the message's text. */
data class Poll(
    val kind: PollKind,
    /** Whether a member may choose several options. */
    val several: Boolean,
    /** Text in its author's order, days in time order. */
    val options: List<PollOption>,
    /** Once closed it takes no votes. */
    val closed: Boolean,
    val can: PollCan,
) {
    /** How many members voted, each once however many options they chose. */
    val voterCount: Int get() = options.flatMapTo(mutableSetOf()) { it.memberIds }.size

    /** A closed poll's options with the most votes, several on a tie; none while open or without a vote. */
    val winners: List<PollOption>
        get() {
            val most = options.maxOfOrNull { it.memberIds.size } ?: 0
            return if (closed && most > 0) options.filter { it.memberIds.size == most } else emptyList()
        }

    /** The ids of the options [memberId] chose. */
    fun chosenBy(memberId: String): Set<String> = options.filter { memberId in it.memberIds }.mapTo(mutableSetOf()) { it.id }

    /** What [memberId]'s whole vote becomes as they tap [optionId]: with it, or without it if they had chosen it. */
    fun voteAfterTap(
        memberId: String,
        optionId: String,
    ): Set<String> {
        val chosen = chosenBy(memberId)
        return when {
            optionId in chosen -> chosen - optionId
            several -> chosen + optionId
            else -> setOf(optionId)
        }
    }

    /** The poll with [optionIds] as [memberId]'s whole vote. */
    fun withVote(
        memberId: String,
        optionIds: Set<String>,
    ): Poll =
        copy(
            options =
                options.map { option ->
                    when {
                        option.id !in optionIds -> option.copy(memberIds = option.memberIds - memberId)
                        memberId in option.memberIds -> option
                        else -> option.copy(memberIds = option.memberIds + memberId)
                    }
                },
        )
}

/** A poll to post with its question; it never changes once posted. */
data class NewPoll(
    val question: String,
    val kind: PollKind,
    val several: Boolean,
    val options: List<PollChoice>,
)
