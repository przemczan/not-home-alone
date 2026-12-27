package com.nothomealone.today

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import com.nothomealone.justsayit.JustSayItOffer
import com.nothomealone.justsayit.JustSayItRepository
import com.nothomealone.justsayit.Saying
import com.nothomealone.justsayit.SayingStep
import com.nothomealone.justsayit.SuggestedEntry
import com.nothomealone.justsayit.heldSentence
import com.nothomealone.modules.SuggestedLook
import com.nothomealone.modules.SuggestionSlot
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_just_say_it_add
import com.nothomealone.resources.common_just_say_it_added
import com.nothomealone.resources.common_just_say_it_partly_added
import com.nothomealone.resources.common_just_say_it_things_to_add
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_quote
import com.nothomealone.resources.mobile_just_say_it_change_said
import com.nothomealone.resources.mobile_just_say_it_nothing_left
import com.nothomealone.resources.mobile_just_say_it_nothing_left_hint
import com.nothomealone.resources.mobile_just_say_it_nothing_yet
import com.nothomealone.resources.mobile_just_say_it_reading
import com.nothomealone.resources.mobile_just_say_it_reading_home
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.QuoteRow
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SuggestionRow
import org.jetbrains.compose.resources.getPluralString
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** "Just say it" on Today: its [offer], null while the member can't use it, and what it works with. */
internal class TodayJustSayIt(
    val offer: JustSayItOffer?,
    val repository: JustSayItRepository,
    val slots: List<SuggestionSlot>,
)

/** What the member says from the dock. A sentence that added nothing comes back to [typed]. */
@Composable
internal fun rememberSaying(
    justSayIt: TodayJustSayIt,
    typed: TypedText,
    snackbar: SnackbarHostState,
): Saying {
    val scope = rememberCoroutineScope()
    val saying =
        remember(justSayIt.repository, justSayIt.slots, typed, snackbar) {
            Saying(
                repository = justSayIt.repository,
                slots = justSayIt.slots,
                scope = scope,
                giveBack = { typed.input.setTextAndPlaceCursorAtEnd(it) },
                onAdded = { titles ->
                    snackbar.show(getPluralString(Res.plurals.common_just_say_it_added, titles.size, titles.size, titles.joinToString()))
                },
            )
        }
    // Leaving Today ends what is being said; the sentence is back in the field when the member returns.
    var held by rememberSaveable { mutableStateOf<String?>(null) }
    LaunchedEffect(saying) {
        held?.takeIf { typed.text.isEmpty() }?.let(typed.input::setTextAndPlaceCursorAtEnd)
        snapshotFlow { saying.step?.heldSentence }.collect { held = it }
    }
    // A failure is about its sentence alone: once that is changed or gone, the same words may be said again.
    val failed = (saying.step as? SayingStep.Failed)?.sentence
    LaunchedEffect(saying, failed, typed.text) { if (failed != null && failed != typed.text) saying.close() }
    return saying
}

/** Stops the reading or closes the suggestions, with the sentence back in the field and nothing over it. */
private fun stopSaying(
    saying: Saying,
    typed: TypedText,
) {
    saying.close()
    typed.closedFor = typed.text
}

/** Back to the field to say it another way. */
private fun changeSaid(
    saying: Saying,
    typed: TypedText,
) {
    saying.close()
    typed.closedFor = null
}

/** The suggestion whose own panel is open, to change it or to make the choice it waits for. */
private class OpenSuggestion(
    val entry: SuggestedEntry,
    val choosing: Boolean,
)

/** The panel of what is being said: its reading, its suggestions, or one of them; null while nothing is. */
@Composable
internal fun sayingPanel(
    saying: Saying,
    typed: TypedText,
): DockPanel? {
    var opened by remember(saying) { mutableStateOf<OpenSuggestion?>(null) }
    val step = saying.step
    val scroll = remember(step?.sentence) { ScrollState(initial = 0) }
    return when (step) {
        null, is SayingStep.Failed -> {
            null
        }

        is SayingStep.Reading -> {
            readingPanel(step, onChange = { changeSaid(saying, typed) }, onClose = { stopSaying(saying, typed) })
        }

        is SayingStep.Suggested -> {
            // Each keeps its look while another one's panel is open, so none of them blinks once it closes.
            val looks = step.suggested.map { entry -> key(entry) { entry to entry.thing.look() } }
            val open = opened?.takeIf { it.entry in step.suggested }
            if (open != null) {
                key(open.entry) { open.entry.thing.panel(open.choosing, onClose = { opened = null }) }
            } else {
                suggestedPanel(
                    step = step,
                    looks = looks,
                    scroll = scroll,
                    onOpen = { entry, choosing -> opened = OpenSuggestion(entry, choosing) },
                    onAdd = saying::add,
                    onChange = { changeSaid(saying, typed) },
                    onClose = { stopSaying(saying, typed) },
                )
            }
        }
    }
}

@Composable
private fun readingPanel(
    step: SayingStep.Reading,
    onChange: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title =
        step.sentTo.name?.let { stringResource(Res.string.mobile_just_say_it_reading, it) }
            ?: stringResource(Res.string.mobile_just_say_it_reading_home)
    return DockPanel(key = "just-say-it-reading", title = title, onClose = onClose) {
        SaidSentence(step.sentence, onChange)
        DetailRow(
            text = title,
            icon = Res.drawable.ic_quote,
            busy = true,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
    }
}

@Composable
private fun suggestedPanel(
    step: SayingStep.Suggested,
    looks: List<Pair<SuggestedEntry, SuggestedLook>>,
    scroll: ScrollState,
    onOpen: (entry: SuggestedEntry, choosing: Boolean) -> Unit,
    onAdd: () -> Unit,
    onChange: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val count = step.kept.size
    val title =
        when {
            count == 0 -> {
                stringResource(Res.string.mobile_just_say_it_nothing_left)
            }

            step.added.isNotEmpty() -> {
                stringResource(
                    Res.string.common_just_say_it_partly_added,
                    step.added.size.toString(),
                    count.toString(),
                )
            }

            else -> {
                pluralStringResource(Res.plurals.common_just_say_it_things_to_add, count, count)
            }
        }
    val supporting =
        when {
            count == 0 -> stringResource(Res.string.mobile_just_say_it_nothing_left_hint)
            step.added.isNotEmpty() -> null
            else -> stringResource(Res.string.mobile_just_say_it_nothing_yet)
        }
    val toChoose = looks.firstNotNullOfOrNull { (entry, look) -> look.choice?.takeUnless { entry.leftOut }?.let { entry to it } }
    val row: (@Composable () -> Unit)? =
        when {
            count == 0 -> {
                null
            }

            toChoose != null -> {
                val (entry, choice) = toChoose
                { DockButtonRow(text = choice.action, icon = choice.icon, onClick = { onOpen(entry, true) }) }
            }

            else -> {
                {
                    DockButtonRow(
                        text = stringResource(Res.string.common_just_say_it_add, count.toString()),
                        icon = Res.drawable.ic_check,
                        busy = step.adding,
                        onClick = onAdd,
                    )
                }
            }
        }
    return DockPanel(key = "just-say-it-suggested", title = title, onClose = onClose, row = row, scroll = scroll) {
        PanelTitle(title, supporting = supporting)
        // Once some of it is added, saying it another way would add that twice.
        if (step.added.isEmpty()) SaidSentence(step.sentence, onChange)
        looks.forEach { (entry, look) ->
            key(entry) {
                SuggestionRow(
                    kind = stringResource(entry.thing.kind),
                    title = entry.thing.title,
                    icon = entry.thing.icon,
                    leftOut = entry.leftOut,
                    onLeaveOut = { entry.leftOut = it },
                    onClick = { onOpen(entry, false) },
                    supporting = look.supporting,
                    question = look.choice?.question,
                    failure = look.failure,
                    enabled = !step.adding,
                )
            }
        }
    }
}

@Composable
private fun SaidSentence(
    sentence: String,
    onChange: () -> Unit,
) = QuoteRow(sentence, changeLabel = stringResource(Res.string.mobile_just_say_it_change_said), onChange = onChange)
