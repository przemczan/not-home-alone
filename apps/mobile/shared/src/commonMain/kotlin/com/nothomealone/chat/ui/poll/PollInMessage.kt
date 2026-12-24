package com.nothomealone.chat.ui.poll

import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.chat.data.Poll
import com.nothomealone.chat.data.PollOption
import com.nothomealone.chat.ui.MessagePeople
import com.nothomealone.modules.NewEventSlot
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_messages_menu
import com.nothomealone.resources.chat_poll_closed
import com.nothomealone.resources.chat_poll_closed_no_votes
import com.nothomealone.resources.chat_poll_closed_tie
import com.nothomealone.resources.chat_poll_most_votes
import com.nothomealone.resources.chat_poll_no_votes
import com.nothomealone.resources.chat_poll_no_votes_for_option
import com.nothomealone.resources.chat_poll_one_choice
import com.nothomealone.resources.chat_poll_option
import com.nothomealone.resources.chat_poll_option_voters
import com.nothomealone.resources.chat_poll_several_choices
import com.nothomealone.resources.chat_poll_voted
import com.nothomealone.resources.chat_poll_votes
import com.nothomealone.resources.chat_poll_voting_offline
import com.nothomealone.resources.chat_poll_who_voted_count
import com.nothomealone.resources.chat_poll_winner
import com.nothomealone.resources.ic_chart_bar_decreasing
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.ui.components.AvatarStackMember
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.VoteTile
import com.nothomealone.ui.components.VoteTileActions
import com.nothomealone.ui.components.WideButton
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** What the controls of a poll in its message do. */
internal class PollInMessageActions(
    val onVote: (optionId: String) -> Unit,
    val onWhoVoted: () -> Unit,
    val onMakeEvent: () -> Unit,
    /** Holding any of them opens the message's options, as holding the message does. */
    val onHold: () -> Unit,
)

/**
 * A message's [poll] in the place of its text, the [question]: what kind it is or how it ended, its options with
 * their votes, who voted, and on a closed date poll [newEvent], the form another module offers to make its date an
 * event. [offline] nobody can vote or make one.
 */
@Composable
internal fun PollInMessage(
    question: String,
    poll: Poll,
    people: MessagePeople,
    today: LocalDate,
    offline: Boolean,
    newEvent: NewEventSlot?,
    actions: PollInMessageActions,
) {
    val holdLabel = stringResource(Res.string.chat_messages_menu)
    Column(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = question,
            style = NhaTheme.typography.body,
            fontWeight = NhaFontWeight.weightSemibold,
            color = NhaTheme.colors.foreground,
        )
        PollStatus(poll)
        Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
            poll.options.forEach { option ->
                PollOptionTile(
                    option = option,
                    poll = poll,
                    people = people,
                    today = today,
                    actions =
                        if (poll.can.vote && !offline) {
                            VoteTileActions(onVote = { actions.onVote(option.id) }, onHold = actions.onHold, holdLabel = holdLabel)
                        } else {
                            null
                        },
                )
            }
        }
        if (offline && poll.can.vote) {
            QuietText(stringResource(Res.string.chat_poll_voting_offline), Modifier.padding(top = NhaSpacing.space2))
        }
        when {
            poll.voterCount > 0 -> WhoVotedButton(poll.voterCount, actions.onWhoVoted, actions.onHold, holdLabel)
            !poll.closed -> QuietText(stringResource(Res.string.chat_poll_no_votes), Modifier.padding(vertical = NhaSpacing.space3))
        }
        if (newEvent != null && !offline && poll.givesDate) {
            WideButton(
                text = stringResource(newEvent.label),
                icon = newEvent.icon,
                onClick = actions.onMakeEvent,
                onHold = actions.onHold,
                holdLabel = holdLabel,
                modifier = Modifier.padding(bottom = NhaSpacing.space1),
            )
        }
    }
}

/** One choice or several while it is open, then how it ended. */
@Composable
private fun PollStatus(poll: Poll) {
    val status =
        when {
            !poll.closed && poll.several -> Res.string.chat_poll_several_choices
            !poll.closed -> Res.string.chat_poll_one_choice
            poll.winners.isEmpty() -> Res.string.chat_poll_closed_no_votes
            poll.winners.size > 1 -> Res.string.chat_poll_closed_tie
            else -> Res.string.chat_poll_closed
        }
    Row(
        modifier = Modifier.padding(top = NhaSpacing.space0Point5, bottom = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            icon = Res.drawable.ic_chart_bar_decreasing,
            contentDescription = null,
            size = NhaSpacing.space4,
            tint = NhaTheme.colors.mutedForeground,
        )
        QuietText(stringResource(status))
    }
}

@Composable
private fun PollOptionTile(
    option: PollOption,
    poll: Poll,
    people: MessagePeople,
    today: LocalDate,
    actions: VoteTileActions?,
) {
    val voters = option.votersViewerFirst(people.viewerId)
    val mine = people.viewerId in option.memberIds
    val won = option in poll.winners
    val text = pollChoiceText(option.choice, today)
    val described =
        if (voters.isEmpty()) {
            stringResource(Res.string.chat_poll_option, text, stringResource(Res.string.chat_poll_no_votes_for_option))
        } else {
            val votes = pluralStringResource(Res.plurals.chat_poll_votes, voters.size, voters.size)
            stringResource(Res.string.chat_poll_option_voters, text, votes, voters.joinToString(", ", transform = people.nameOf))
        }
    VoteTile(
        text = text,
        voters =
            voters.map { id ->
                val member = people.byId[id]
                AvatarStackMember(people.nameOf(id), memberColor(member?.colour), member?.avatarUrl)
            },
        share = if (poll.voterCount == 0) 0f else voters.size.toFloat() / poll.voterCount,
        mine = mine,
        strong = if (poll.closed) won else mine,
        description = if (won) stringResource(Res.string.chat_poll_winner, described) else described,
        actions = actions,
        note = if (won) stringResource(Res.string.chat_poll_most_votes) else null,
    )
}

/** Who chose the option, the viewer before the others. */
internal fun PollOption.votersViewerFirst(viewerId: String?): List<String> = memberIds.sortedByDescending { it == viewerId }

/** "4 voted", which opens who voted for what. */
@Composable
private fun WhoVotedButton(
    voterCount: Int,
    onClick: () -> Unit,
    onHold: () -> Unit,
    holdLabel: String,
) {
    val voted = pluralStringResource(Res.plurals.chat_poll_voted, voterCount, voterCount)
    val description = stringResource(Res.string.chat_poll_who_voted_count, voted)
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    Row(
        modifier =
            Modifier
                .heightIn(min = NhaSpacing.space12)
                .nhaFocusRing(interactionSource, RoundedCornerShape(NhaRadius.lg))
                .alpha(if (pressed) PRESSED_ALPHA else 1f)
                .combinedClickable(
                    interactionSource = interactionSource,
                    indication = null,
                    role = Role.Button,
                    onLongClickLabel = holdLabel,
                    onLongClick = onHold,
                    onClick = onClick,
                ).semantics { contentDescription = description },
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        QuietText(voted)
        Icon(
            icon = Res.drawable.ic_chevron_right,
            contentDescription = null,
            size = NhaSpacing.space4,
            tint = NhaTheme.colors.mutedForeground,
        )
    }
}

@Composable
private fun QuietText(
    text: String,
    modifier: Modifier = Modifier,
) {
    Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground, modifier = modifier)
}

/** How far "4 voted" dims while pressed, as an author's avatar does. */
private const val PRESSED_ALPHA = 0.7f
