package com.nothomealone.tasks.rewards.ui

import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_gift
import com.nothomealone.resources.rewards_emoji_label
import com.nothomealone.resources.rewards_emoji_names_art
import com.nothomealone.resources.rewards_emoji_names_bicycle
import com.nothomealone.resources.rewards_emoji_names_board_game
import com.nothomealone.resources.rewards_emoji_names_books
import com.nothomealone.resources.rewards_emoji_names_camping
import com.nothomealone.resources.rewards_emoji_names_clothes
import com.nothomealone.resources.rewards_emoji_names_doughnut
import com.nothomealone.resources.rewards_emoji_names_film
import com.nothomealone.resources.rewards_emoji_names_football
import com.nothomealone.resources.rewards_emoji_names_ice_cream
import com.nothomealone.resources.rewards_emoji_names_late_evening
import com.nothomealone.resources.rewards_emoji_names_lollipop
import com.nothomealone.resources.rewards_emoji_names_money
import com.nothomealone.resources.rewards_emoji_names_phone
import com.nothomealone.resources.rewards_emoji_names_pizza
import com.nothomealone.resources.rewards_emoji_names_popcorn
import com.nothomealone.resources.rewards_emoji_names_puzzle
import com.nothomealone.resources.rewards_emoji_names_roller_coaster
import com.nothomealone.resources.rewards_emoji_names_sleepover
import com.nothomealone.resources.rewards_emoji_names_swimming
import com.nothomealone.resources.rewards_emoji_names_television
import com.nothomealone.resources.rewards_emoji_names_toy
import com.nothomealone.resources.rewards_emoji_names_video_game
import com.nothomealone.resources.rewards_emoji_names_zoo
import com.nothomealone.resources.rewards_emoji_none
import com.nothomealone.resources.rewards_rewards_optional
import com.nothomealone.ui.components.EmojiButton
import com.nothomealone.ui.components.LeadEmoji
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.NoEmojiButton
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.theme.NhaSpacing
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** One emoji a reward can have, and its name for screen readers. */
internal data class RewardEmoji(
    val emoji: String,
    val name: StringResource,
)

/** The fixed set, the same and in the same order as the server's (packages/contracts/src/rewards/reward-emoji.ts), which refuses any other. */
internal val rewardEmoji: List<RewardEmoji> =
    listOf(
        RewardEmoji("🍦", Res.string.rewards_emoji_names_ice_cream),
        RewardEmoji("🍕", Res.string.rewards_emoji_names_pizza),
        RewardEmoji("🍩", Res.string.rewards_emoji_names_doughnut),
        RewardEmoji("🍭", Res.string.rewards_emoji_names_lollipop),
        RewardEmoji("🍿", Res.string.rewards_emoji_names_popcorn),
        RewardEmoji("🎬", Res.string.rewards_emoji_names_film),
        RewardEmoji("📺", Res.string.rewards_emoji_names_television),
        RewardEmoji("🎮", Res.string.rewards_emoji_names_video_game),
        RewardEmoji("📱", Res.string.rewards_emoji_names_phone),
        RewardEmoji("🎲", Res.string.rewards_emoji_names_board_game),
        RewardEmoji("🧩", Res.string.rewards_emoji_names_puzzle),
        RewardEmoji("🧸", Res.string.rewards_emoji_names_toy),
        RewardEmoji("📚", Res.string.rewards_emoji_names_books),
        RewardEmoji("🎨", Res.string.rewards_emoji_names_art),
        RewardEmoji("⚽", Res.string.rewards_emoji_names_football),
        RewardEmoji("🚲", Res.string.rewards_emoji_names_bicycle),
        RewardEmoji("🏊", Res.string.rewards_emoji_names_swimming),
        RewardEmoji("🎢", Res.string.rewards_emoji_names_roller_coaster),
        RewardEmoji("🦁", Res.string.rewards_emoji_names_zoo),
        RewardEmoji("⛺", Res.string.rewards_emoji_names_camping),
        RewardEmoji("🌙", Res.string.rewards_emoji_names_late_evening),
        RewardEmoji("🛌", Res.string.rewards_emoji_names_sleepover),
        RewardEmoji("👕", Res.string.rewards_emoji_names_clothes),
        RewardEmoji("💰", Res.string.rewards_emoji_names_money),
    )

/** A reward's own [emoji] before its name, or a gift while it has none. */
@Composable
internal fun RewardTile(emoji: String) {
    if (emoji.isEmpty()) LeadTile(Res.drawable.ic_gift) else LeadEmoji(emoji)
}

/** The emoji of a reward's form, the gift of none first. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun RewardEmojiPicker(
    picked: String,
    onPick: (String) -> Unit,
) {
    PanelLabel("${stringResource(Res.string.rewards_emoji_label)} ${stringResource(Res.string.rewards_rewards_optional)}")
    FlowRow(modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space1)) {
        NoEmojiButton(
            icon = Res.drawable.ic_gift,
            name = stringResource(Res.string.rewards_emoji_none),
            selected = picked.isEmpty(),
            onClick = { onPick("") },
            modifier = Modifier.testTag("reward-emoji-none"),
        )
        rewardEmoji.forEach { (emoji, name) ->
            EmojiButton(emoji = emoji, name = stringResource(name), selected = emoji == picked, onClick = { onPick(emoji) })
        }
    }
}
