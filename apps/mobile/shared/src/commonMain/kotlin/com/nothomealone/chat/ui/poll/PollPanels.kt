package com.nothomealone.chat.ui.poll

import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.nothomealone.chat.data.Poll
import com.nothomealone.chat.data.PollOption
import com.nothomealone.chat.ui.MessagePeople
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_poll_close
import com.nothomealone.resources.chat_poll_close_body
import com.nothomealone.resources.chat_poll_close_title
import com.nothomealone.resources.chat_poll_no_votes_for_option
import com.nothomealone.resources.chat_poll_pick_date
import com.nothomealone.resources.chat_poll_votes
import com.nothomealone.resources.chat_poll_who_voted
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.questionPanel
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** Who voted for what: each option of the [poll] with its votes, over the members who chose it. */
@Composable
internal fun whoVotedPanel(
    question: String,
    poll: Poll,
    people: MessagePeople,
    today: LocalDate,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.chat_poll_who_voted)
    return DockPanel(key = "poll-who-voted", title = title, onClose = onClose) {
        PanelTitle(title, supporting = question)
        poll.options.forEach { option ->
            val voters = option.votersViewerFirst(people.viewerId)
            PanelLabel(
                text = pollChoiceText(option.choice, today),
                value = if (voters.isEmpty()) null else votesText(voters.size),
                strong = true,
            )
            if (voters.isEmpty()) PanelText(stringResource(Res.string.chat_poll_no_votes_for_option))
            voters.forEach { Voter(it, people) }
        }
    }
}

@Composable
private fun Voter(
    memberId: String,
    people: MessagePeople,
) {
    val name = people.nameOf(memberId)
    val member = people.byId[memberId]
    ScreenRow(
        title = name,
        // The title already says the name.
        lead = {
            Box(modifier = Modifier.clearAndSetSemantics {}) {
                Avatar(name = name, color = memberColor(member?.colour), photoUrl = member?.avatarUrl)
            }
        },
    )
}

/** Asks before a poll is closed, as it can't be opened again. */
@Composable
internal fun closePollPanel(
    onClosePoll: () -> Unit,
    onClose: () -> Unit,
): DockPanel =
    questionPanel(
        key = "poll-close",
        title = stringResource(Res.string.chat_poll_close_title),
        text = stringResource(Res.string.chat_poll_close_body),
        act = stringResource(Res.string.chat_poll_close),
        onAct = {
            onClose()
            onClosePoll()
        },
        onClose = onClose,
    )

/** On a tie, which of the [poll]'s winning dates the event is on. */
@Composable
internal fun pickDatePanel(
    question: String,
    poll: Poll,
    today: LocalDate,
    onPick: (PollOption) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.chat_poll_pick_date)
    return DockPanel(key = "poll-pick-date", title = title, onClose = onClose) {
        PanelTitle(title, supporting = question)
        poll.winners.forEach { option ->
            OptionRow(
                text = pollChoiceText(option.choice, today),
                icon = Res.drawable.ic_calendar,
                value = votesText(option.memberIds.size),
                trailing = {
                    Icon(
                        icon = Res.drawable.ic_chevron_right,
                        contentDescription = null,
                        size = NhaSpacing.space5,
                        tint = NhaTheme.colors.mutedForeground,
                    )
                },
                onClick = closeThen { onPick(option) },
            )
        }
    }
}

@Composable
private fun votesText(votes: Int): String = pluralStringResource(Res.plurals.chat_poll_votes, votes, votes)
