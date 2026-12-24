package com.nothomealone.chat.data

import kotlin.test.Test
import kotlin.test.assertEquals

class PollTest {
    @Test
    fun aTapChoosesAnOptionInPlaceOfTheOtherUnlessSeveralAreAllowed() {
        val poll = poll(pizza = listOf("anna"), soup = emptyList())

        assertEquals(setOf("soup"), poll.voteAfterTap("anna", "soup"))
        assertEquals(setOf("pizza", "soup"), poll.copy(several = true).voteAfterTap("anna", "soup"))
        assertEquals(emptySet(), poll.voteAfterTap("anna", "pizza"))
    }

    @Test
    fun aVoteMovesOnlyItsMembersAndKeepsTheOrderOfTheOthers() {
        val voted = poll(pizza = listOf("anna", "tomek"), soup = listOf("ola")).withVote("anna", setOf("soup"))

        assertEquals(listOf(listOf("tomek"), listOf("ola", "anna")), voted.options.map { it.memberIds })
        assertEquals(3, voted.voterCount)
    }

    @Test
    fun onlyAClosedPollWithVotesHasWinnersAndATieHasSeveral() {
        val tie = poll(pizza = listOf("anna"), soup = listOf("ola"))

        assertEquals(emptyList(), tie.winners)
        assertEquals(listOf("pizza", "soup"), tie.copy(closed = true).winners.map { it.id })
        assertEquals(emptyList(), poll(pizza = emptyList(), soup = emptyList()).copy(closed = true).winners)
    }

    private fun poll(
        pizza: List<String>,
        soup: List<String>,
    ) = Poll(
        kind = PollKind.Text,
        several = false,
        options = listOf(PollOption("pizza", PollChoice.Words("Pizza"), pizza), PollOption("soup", PollChoice.Words("Soup"), soup)),
        closed = false,
        can = PollCan(vote = true, close = true),
    )
}
