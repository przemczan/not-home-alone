package com.nothomealone.ui.catalogue

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_form_make_event
import com.nothomealone.resources.chat_messages_menu
import com.nothomealone.resources.chat_poll_most_votes
import com.nothomealone.resources.ic_calendar_plus
import com.nothomealone.resources.mobile_catalogue_avatar_anna
import com.nothomealone.resources.mobile_catalogue_avatar_jan
import com.nothomealone.resources.mobile_catalogue_avatar_ola
import com.nothomealone.resources.mobile_catalogue_avatar_tomek
import com.nothomealone.text.dayHeading
import com.nothomealone.ui.components.AvatarStackMember
import com.nothomealone.ui.components.VoteTile
import com.nothomealone.ui.components.VoteTileActions
import com.nothomealone.ui.components.WideButton
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.plus
import org.jetbrains.compose.resources.stringResource

/** An open vote to tap, with the viewer's own and one with many voters, then a closed one with its winner and what can be made of it. */
@Composable
internal fun VoteSamples() {
    val colours = NhaTheme.colors.members
    val anna = AvatarStackMember(stringResource(Res.string.mobile_catalogue_avatar_anna), colours.blue)
    val tomek = AvatarStackMember(stringResource(Res.string.mobile_catalogue_avatar_tomek), colours.orange)
    val jan = AvatarStackMember(stringResource(Res.string.mobile_catalogue_avatar_jan), colours.green)
    val ola = AvatarStackMember(stringResource(Res.string.mobile_catalogue_avatar_ola), colours.pink)
    val others = listOf(listOf(tomek, ola), listOf(tomek, jan, ola, tomek), emptyList())
    val hold = stringResource(Res.string.chat_messages_menu)
    var chosen by remember { mutableStateOf(0) }
    PageSample {
        Column(modifier = Modifier.padding(NhaSpacing.space5), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
            others.forEachIndexed { index, voted ->
                val mine = index == chosen
                val voters = if (mine) listOf(anna) + voted else voted
                VoteSample(index, voters, mine, strong = mine, actions = VoteTileActions({ chosen = index }, {}, hold))
            }
            VoteSample(0, listOf(anna, tomek, ola), mine = true, strong = true, note = stringResource(Res.string.chat_poll_most_votes))
            VoteSample(1, listOf(jan), mine = false, strong = false)
            WideButton(
                text = stringResource(Res.string.calendar_form_make_event),
                icon = Res.drawable.ic_calendar_plus,
                onClick = {},
            )
        }
    }
}

@Composable
private fun VoteSample(
    index: Int,
    voters: List<AvatarStackMember>,
    mine: Boolean,
    strong: Boolean,
    actions: VoteTileActions? = null,
    note: String? = null,
) {
    val day = dayHeading(SampleToday.plus(index, DateTimeUnit.DAY))
    VoteTile(
        text = day,
        voters = voters,
        share = voters.size / SAMPLE_VOTERS,
        mine = mine,
        strong = strong,
        description = day,
        actions = actions,
        note = note,
    )
}

/** How many voted in the samples. */
private const val SAMPLE_VOTERS = 5f
