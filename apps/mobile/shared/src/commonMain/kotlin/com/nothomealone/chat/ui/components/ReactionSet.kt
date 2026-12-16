package com.nothomealone.chat.ui.components

import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_reactions_groups_celebration
import com.nothomealone.resources.chat_reactions_groups_everyday
import com.nothomealone.resources.chat_reactions_groups_hands
import com.nothomealone.resources.chat_reactions_groups_hearts
import com.nothomealone.resources.chat_reactions_groups_smileys
import com.nothomealone.resources.chat_reactions_names_angry
import com.nothomealone.resources.chat_reactions_names_birthday_cake
import com.nothomealone.resources.chat_reactions_names_blue_heart
import com.nothomealone.resources.chat_reactions_names_broken_heart
import com.nothomealone.resources.chat_reactions_names_check_mark
import com.nothomealone.resources.chat_reactions_names_clapping
import com.nothomealone.resources.chat_reactions_names_coffee
import com.nothomealone.resources.chat_reactions_names_cross_mark
import com.nothomealone.resources.chat_reactions_names_crying
import com.nothomealone.resources.chat_reactions_names_eyes
import com.nothomealone.resources.chat_reactions_names_fire
import com.nothomealone.resources.chat_reactions_names_flexed_biceps
import com.nothomealone.resources.chat_reactions_names_folded_hands
import com.nothomealone.resources.chat_reactions_names_gift
import com.nothomealone.resources.chat_reactions_names_green_heart
import com.nothomealone.resources.chat_reactions_names_grinning
import com.nothomealone.resources.chat_reactions_names_handshake
import com.nothomealone.resources.chat_reactions_names_heart_eyes
import com.nothomealone.resources.chat_reactions_names_house
import com.nothomealone.resources.chat_reactions_names_hugging
import com.nothomealone.resources.chat_reactions_names_hundred_points
import com.nothomealone.resources.chat_reactions_names_ok_hand
import com.nothomealone.resources.chat_reactions_names_open_mouth
import com.nothomealone.resources.chat_reactions_names_orange_heart
import com.nothomealone.resources.chat_reactions_names_party_popper
import com.nothomealone.resources.chat_reactions_names_partying_face
import com.nothomealone.resources.chat_reactions_names_pizza
import com.nothomealone.resources.chat_reactions_names_pleading
import com.nothomealone.resources.chat_reactions_names_purple_heart
import com.nothomealone.resources.chat_reactions_names_question_mark
import com.nothomealone.resources.chat_reactions_names_raised_hands
import com.nothomealone.resources.chat_reactions_names_red_heart
import com.nothomealone.resources.chat_reactions_names_sleeping
import com.nothomealone.resources.chat_reactions_names_smiling
import com.nothomealone.resources.chat_reactions_names_smiling_with_hearts
import com.nothomealone.resources.chat_reactions_names_sparkles
import com.nothomealone.resources.chat_reactions_names_star
import com.nothomealone.resources.chat_reactions_names_sunglasses
import com.nothomealone.resources.chat_reactions_names_sweat_smile
import com.nothomealone.resources.chat_reactions_names_tears_of_joy
import com.nothomealone.resources.chat_reactions_names_thinking
import com.nothomealone.resources.chat_reactions_names_thumbs_down
import com.nothomealone.resources.chat_reactions_names_thumbs_up
import com.nothomealone.resources.chat_reactions_names_trophy
import com.nothomealone.resources.chat_reactions_names_two_hearts
import com.nothomealone.resources.chat_reactions_names_upside_down
import com.nothomealone.resources.chat_reactions_names_victory
import com.nothomealone.resources.chat_reactions_names_waving
import com.nothomealone.resources.chat_reactions_names_yellow_heart
import org.jetbrains.compose.resources.StringResource

// The fixed set of reactions the app ships, the same as the web's and the server's
// (packages/contracts/src/chat/reactions.ts, docs/design-system/decisions/0009): drawn by the phone's own
// emoji font, each named for screen readers by its translated name.

/** A group of the fuller set, in the order the picker shows them. */
enum class ReactionGroup(
    val title: StringResource,
) {
    Smileys(Res.string.chat_reactions_groups_smileys),
    Hearts(Res.string.chat_reactions_groups_hearts),
    Hands(Res.string.chat_reactions_groups_hands),
    Celebration(Res.string.chat_reactions_groups_celebration),
    Everyday(Res.string.chat_reactions_groups_everyday),
}

/** One emoji a member may react with, its name for screen readers and its group. */
data class ReactionEmoji(
    val emoji: String,
    val name: StringResource,
    val group: ReactionGroup,
)

/** Every reaction, by group, in the order the picker shows them; the server refuses any other emoji. */
val reactionEmoji: List<ReactionEmoji> =
    listOf(
        ReactionEmoji("😂", Res.string.chat_reactions_names_tears_of_joy, ReactionGroup.Smileys),
        ReactionEmoji("😮", Res.string.chat_reactions_names_open_mouth, ReactionGroup.Smileys),
        ReactionEmoji("😢", Res.string.chat_reactions_names_crying, ReactionGroup.Smileys),
        ReactionEmoji("😀", Res.string.chat_reactions_names_grinning, ReactionGroup.Smileys),
        ReactionEmoji("😊", Res.string.chat_reactions_names_smiling, ReactionGroup.Smileys),
        ReactionEmoji("😍", Res.string.chat_reactions_names_heart_eyes, ReactionGroup.Smileys),
        ReactionEmoji("🥰", Res.string.chat_reactions_names_smiling_with_hearts, ReactionGroup.Smileys),
        ReactionEmoji("😎", Res.string.chat_reactions_names_sunglasses, ReactionGroup.Smileys),
        ReactionEmoji("🤔", Res.string.chat_reactions_names_thinking, ReactionGroup.Smileys),
        ReactionEmoji("😅", Res.string.chat_reactions_names_sweat_smile, ReactionGroup.Smileys),
        ReactionEmoji("🙃", Res.string.chat_reactions_names_upside_down, ReactionGroup.Smileys),
        ReactionEmoji("😴", Res.string.chat_reactions_names_sleeping, ReactionGroup.Smileys),
        ReactionEmoji("🤗", Res.string.chat_reactions_names_hugging, ReactionGroup.Smileys),
        ReactionEmoji("😡", Res.string.chat_reactions_names_angry, ReactionGroup.Smileys),
        ReactionEmoji("🥺", Res.string.chat_reactions_names_pleading, ReactionGroup.Smileys),
        ReactionEmoji("❤️", Res.string.chat_reactions_names_red_heart, ReactionGroup.Hearts),
        ReactionEmoji("🧡", Res.string.chat_reactions_names_orange_heart, ReactionGroup.Hearts),
        ReactionEmoji("💛", Res.string.chat_reactions_names_yellow_heart, ReactionGroup.Hearts),
        ReactionEmoji("💚", Res.string.chat_reactions_names_green_heart, ReactionGroup.Hearts),
        ReactionEmoji("💙", Res.string.chat_reactions_names_blue_heart, ReactionGroup.Hearts),
        ReactionEmoji("💜", Res.string.chat_reactions_names_purple_heart, ReactionGroup.Hearts),
        ReactionEmoji("💔", Res.string.chat_reactions_names_broken_heart, ReactionGroup.Hearts),
        ReactionEmoji("💕", Res.string.chat_reactions_names_two_hearts, ReactionGroup.Hearts),
        ReactionEmoji("👍", Res.string.chat_reactions_names_thumbs_up, ReactionGroup.Hands),
        ReactionEmoji("🙏", Res.string.chat_reactions_names_folded_hands, ReactionGroup.Hands),
        ReactionEmoji("👎", Res.string.chat_reactions_names_thumbs_down, ReactionGroup.Hands),
        ReactionEmoji("👏", Res.string.chat_reactions_names_clapping, ReactionGroup.Hands),
        ReactionEmoji("🙌", Res.string.chat_reactions_names_raised_hands, ReactionGroup.Hands),
        ReactionEmoji("👋", Res.string.chat_reactions_names_waving, ReactionGroup.Hands),
        ReactionEmoji("💪", Res.string.chat_reactions_names_flexed_biceps, ReactionGroup.Hands),
        ReactionEmoji("🤝", Res.string.chat_reactions_names_handshake, ReactionGroup.Hands),
        ReactionEmoji("✌️", Res.string.chat_reactions_names_victory, ReactionGroup.Hands),
        ReactionEmoji("👌", Res.string.chat_reactions_names_ok_hand, ReactionGroup.Hands),
        ReactionEmoji("🎉", Res.string.chat_reactions_names_party_popper, ReactionGroup.Celebration),
        ReactionEmoji("🎂", Res.string.chat_reactions_names_birthday_cake, ReactionGroup.Celebration),
        ReactionEmoji("🎁", Res.string.chat_reactions_names_gift, ReactionGroup.Celebration),
        ReactionEmoji("🥳", Res.string.chat_reactions_names_partying_face, ReactionGroup.Celebration),
        ReactionEmoji("✨", Res.string.chat_reactions_names_sparkles, ReactionGroup.Celebration),
        ReactionEmoji("🔥", Res.string.chat_reactions_names_fire, ReactionGroup.Celebration),
        ReactionEmoji("⭐", Res.string.chat_reactions_names_star, ReactionGroup.Celebration),
        ReactionEmoji("🏆", Res.string.chat_reactions_names_trophy, ReactionGroup.Celebration),
        ReactionEmoji("✅", Res.string.chat_reactions_names_check_mark, ReactionGroup.Everyday),
        ReactionEmoji("❌", Res.string.chat_reactions_names_cross_mark, ReactionGroup.Everyday),
        ReactionEmoji("❓", Res.string.chat_reactions_names_question_mark, ReactionGroup.Everyday),
        ReactionEmoji("👀", Res.string.chat_reactions_names_eyes, ReactionGroup.Everyday),
        ReactionEmoji("💯", Res.string.chat_reactions_names_hundred_points, ReactionGroup.Everyday),
        ReactionEmoji("☕", Res.string.chat_reactions_names_coffee, ReactionGroup.Everyday),
        ReactionEmoji("🍕", Res.string.chat_reactions_names_pizza, ReactionGroup.Everyday),
        ReactionEmoji("🏠", Res.string.chat_reactions_names_house, ReactionGroup.Everyday),
    )

/** The six quick reactions, offered first (docs/chat/spec.md#messages). */
val quickReactions: List<String> = listOf("👍", "❤️", "😂", "😮", "😢", "🙏")

private val reactionsByEmoji: Map<String, ReactionEmoji> = reactionEmoji.associateBy { it.emoji }

/** The reaction of [emoji]; null for one outside the set, which only an old message could hold. */
fun reactionOf(emoji: String): ReactionEmoji? = reactionsByEmoji[emoji]
