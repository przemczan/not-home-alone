package com.nothomealone.today

import androidx.compose.foundation.text.input.clearText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import com.nothomealone.justsayit.JustSayItOffer
import com.nothomealone.justsayit.SENTENCE_MAX_LENGTH
import com.nothomealone.justsayit.Saying
import com.nothomealone.justsayit.SayingFailure
import com.nothomealone.justsayit.SayingStep
import com.nothomealone.justsayit.readsAsSentence
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_just_say_it_by_hand
import com.nothomealone.resources.common_just_say_it_failures_changed
import com.nothomealone.resources.common_just_say_it_failures_needs_admin
import com.nothomealone.resources.common_just_say_it_failures_not_answering
import com.nothomealone.resources.common_just_say_it_failures_not_usable
import com.nothomealone.resources.common_just_say_it_failures_nothing_found
import com.nothomealone.resources.common_just_say_it_failures_off
import com.nothomealone.resources.common_just_say_it_failures_too_many_tries
import com.nothomealone.resources.common_just_say_it_nothing_found_hint
import com.nothomealone.resources.common_just_say_it_title
import com.nothomealone.resources.common_just_say_it_try_again
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_quote
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.mobile_just_say_it_offline
import com.nothomealone.resources.mobile_just_say_it_or_by_hand
import com.nothomealone.resources.mobile_just_say_it_sends_to
import com.nothomealone.resources.mobile_just_say_it_stays_home
import com.nothomealone.resources.mobile_just_say_it_too_long
import com.nothomealone.resources.mobile_today_add_typed
import com.nothomealone.ui.components.CalloutRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** What "Just say it" can do with the line typed now. */
internal class SayingTyped(
    /** The line reads as a sentence that can be said now, so saying it comes first and is what the arrow does. */
    val first: Boolean,
    /** Why saying this very line just failed; null when it didn't. */
    val failure: SayingFailure?,
    /** Who the line is sent to, or why it can't be said. */
    val supporting: String,
    val enabled: Boolean,
    val say: (text: String) -> Unit,
) {
    val canTryAgain: Boolean get() = enabled && failure != SayingFailure.TooManyTries && failure != SayingFailure.NeedsAdmin
}

/** Null where the member can't use "Just say it", unless it just failed: then it still says why. */
@Composable
internal fun sayingTypedOf(
    typed: TypedText,
    offer: JustSayItOffer?,
    saying: Saying,
    offline: Boolean,
    canAddByHand: Boolean,
): SayingTyped? {
    val text = typed.text
    val failure = (saying.step as? SayingStep.Failed)?.takeIf { it.sentence == text }?.failure
    if (offer == null && failure == null) return null
    val obstacle =
        when {
            offline -> {
                stringResource(Res.string.mobile_just_say_it_offline)
            }

            offer?.needsAdmin == true -> {
                stringResource(Res.string.common_just_say_it_failures_needs_admin)
            }

            text.length > SENTENCE_MAX_LENGTH -> {
                pluralStringResource(Res.plurals.mobile_just_say_it_too_long, text.length, text.length, SENTENCE_MAX_LENGTH.toString())
            }

            else -> {
                null
            }
        }
    // Nothing said here gets anywhere until that changes, so the arrow adds the line by hand meanwhile.
    val isOutOfUse = offline || offer == null || offer.needsAdmin
    return SayingTyped(
        first = (readsAsSentence(text) && !isOutOfUse) || !canAddByHand,
        failure = failure,
        supporting =
            obstacle
                ?: offer?.sentTo?.name?.let { stringResource(Res.string.mobile_just_say_it_sends_to, it) }
                ?: stringResource(Res.string.mobile_just_say_it_stays_home),
        enabled = offer != null && obstacle == null,
        say = { said ->
            if (offer != null) {
                typed.input.clearText()
                typed.closedFor = null
                saying.say(said, offer.sentTo)
            }
        },
    )
}

/**
 * Over the field while the member types: saying the line, where they may ([saying]), and what it can become by hand.
 * The one the dock's arrow does is marked: saying it where that comes first, else the first of [choices].
 */
@Composable
internal fun typedPanel(
    typed: TypedText,
    choices: List<AddingChoice>,
    saying: SayingTyped?,
    onClose: () -> Unit,
): DockPanel {
    val text = typed.text
    val saysFirst = saying != null && (saying.first || saying.failure != null)
    val title =
        if (saysFirst) stringResource(Res.string.common_just_say_it_title) else stringResource(Res.string.mobile_today_add_typed, text)
    return DockPanel(
        key = "today-typed",
        title = title,
        onClose = onClose,
        keepsTyping = true,
    ) {
        if (saysFirst) {
            if (saying.failure == null) SayRow(saying, text) else FailedRows(saying, saying.failure, text)
            if (choices.isNotEmpty()) PanelLabel(stringResource(Res.string.mobile_just_say_it_or_by_hand))
        } else {
            PanelTitle(title)
        }
        val arrowSays = saying?.first == true
        choices.forEachIndexed { index, choice ->
            val become = choice.typed ?: return@forEachIndexed
            OptionRow(
                text = become.label,
                icon = choice.adding.icon,
                arrowDoes = index == 0 && !arrowSays,
                onClick = { typed.add(text, become) },
            )
        }
        if (saying != null && !saysFirst) SayRow(saying, text)
    }
}

@Composable
private fun SayRow(
    saying: SayingTyped,
    text: String,
) = OptionRow(
    text = stringResource(Res.string.common_just_say_it_title),
    icon = Res.drawable.ic_quote,
    supporting = saying.supporting,
    enabled = saying.enabled,
    arrowDoes = saying.first && saying.enabled,
    onClick = { saying.say(text) },
)

/** Why the line got no suggestions, and trying once more where that may help. */
@Composable
private fun FailedRows(
    saying: SayingTyped,
    failure: SayingFailure,
    text: String,
) {
    val hint =
        when (failure) {
            SayingFailure.NothingFound -> stringResource(Res.string.common_just_say_it_nothing_found_hint)
            SayingFailure.ProviderChanged if saying.enabled -> saying.supporting
            else -> stringResource(Res.string.common_just_say_it_by_hand)
        }
    CalloutRow(
        title = stringResource(failure.words),
        text = hint,
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
    ) {
        Icon(icon = Res.drawable.ic_circle_alert, contentDescription = null, tint = NhaTheme.colors.destructiveText)
    }
    if (saying.canTryAgain) {
        OptionRow(
            text = stringResource(Res.string.common_just_say_it_try_again),
            icon = Res.drawable.ic_refresh_cw,
            onClick = { saying.say(text) },
        )
    }
}

private val SayingFailure.words: StringResource
    get() =
        when (this) {
            SayingFailure.NotAnswering -> Res.string.common_just_say_it_failures_not_answering
            SayingFailure.Off -> Res.string.common_just_say_it_failures_off
            SayingFailure.ProviderChanged -> Res.string.common_just_say_it_failures_changed
            SayingFailure.NeedsAdmin -> Res.string.common_just_say_it_failures_needs_admin
            SayingFailure.NotUsable -> Res.string.common_just_say_it_failures_not_usable
            SayingFailure.TooManyTries -> Res.string.common_just_say_it_failures_too_many_tries
            SayingFailure.NothingFound -> Res.string.common_just_say_it_failures_nothing_found
        }
