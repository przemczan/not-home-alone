package com.nothomealone.justsayit

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.nothomealone.modules.SuggestedThing
import com.nothomealone.modules.SuggestionSlot
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** A text of more words than this reads as a sentence. */
private const val WORDS_OF_A_THING = 3

private val whitespace = Regex("""\s+""")

/** Whether [text] is more likely something to say than the name of one thing, so "Just say it" comes first. */
fun readsAsSentence(text: String): Boolean = ',' in text || text.trim().split(whitespace).size > WORDS_OF_A_THING

/** Where a sentence said in the dock is. */
sealed interface SayingStep {
    val sentence: String

    data class Reading(
        override val sentence: String,
        val sentTo: SentenceReceiver,
    ) : SayingStep

    /** The sentence is back in the field. It isn't tried again by itself, as each try may cost money. */
    data class Failed(
        override val sentence: String,
        val failure: SayingFailure,
    ) : SayingStep

    /** [suggested] is there to check: nothing of it is added yet. */
    data class Suggested(
        override val sentence: String,
        val suggested: List<SuggestedEntry>,
        /** The titles added by a try that left others behind. */
        val added: List<String> = emptyList(),
        val adding: Boolean = false,
    ) : SayingStep {
        /** What would be added now. */
        val kept: List<SuggestedEntry> get() = suggested.filterNot { it.leftOut }
    }
}

/** The sentence while it is neither in the field nor added, so it would be lost with the screen; null otherwise. */
val SayingStep.heldSentence: String?
    get() =
        when (this) {
            is SayingStep.Reading -> sentence
            is SayingStep.Failed -> null
            is SayingStep.Suggested -> sentence.takeIf { !adding && added.isEmpty() }
        }

/** One suggestion in the list, which the member may leave out and put back. */
@Stable
class SuggestedEntry(
    val key: Int,
    val thing: SuggestedThing,
) {
    var leftOut: Boolean by mutableStateOf(false)
}

/**
 * "Just say it" from the sentence to what was added: it asks [repository], hands each suggestion to the one of [slots]
 * that takes it, and adds what the member kept. Leaving the screen, and so its [scope], ends a call to the provider, but
 * not an adding under way.
 */
@Stable
class Saying(
    private val repository: JustSayItRepository,
    private val slots: List<SuggestionSlot>,
    private val scope: CoroutineScope,
    /** Puts a sentence that added nothing back where it was typed. */
    private val giveBack: (sentence: String) -> Unit,
    /** Says what was added, by title. */
    private val onAdded: suspend (titles: List<String>) -> Unit,
) {
    /** Null while nothing is said. */
    var step: SayingStep? by mutableStateOf(null)
        private set

    private var reading: Job? = null

    /** Sends [sentence] to [sentTo], whom the member was told of. */
    fun say(
        sentence: String,
        sentTo: SentenceReceiver,
    ) {
        reading?.cancel()
        step = SayingStep.Reading(sentence, sentTo)
        reading =
            scope.launch {
                step =
                    try {
                        SayingStep.Suggested(sentence, entriesOf(sentence, sentTo))
                    } catch (failed: SayingFailedException) {
                        giveBack(sentence)
                        SayingStep.Failed(sentence, failed.failure)
                    }
            }
    }

    /**
     * Stops the reading, or closes the suggestions. The sentence goes back to the field, unless some of it was added
     * already: saying it again would add that twice.
     */
    fun close() {
        val closed = step ?: return
        if (closed is SayingStep.Suggested && closed.adding) return
        reading?.cancel()
        step = null
        val added = (closed as? SayingStep.Suggested)?.added.orEmpty()
        when {
            added.isNotEmpty() -> scope.launch { onAdded(added) }
            closed !is SayingStep.Failed -> giveBack(closed.sentence)
        }
    }

    /** Adds what is kept, all at once. What couldn't be added stays, with why, beside what was left out. */
    fun add() {
        val before = step as? SayingStep.Suggested ?: return
        val kept = before.kept
        if (before.adding || kept.isEmpty()) return
        step = before.copy(adding = true)
        scope.launch(start = CoroutineStart.UNDISPATCHED) {
            val added =
                withContext(NonCancellable) {
                    coroutineScope { kept.map { entry -> async { entry.takeIf { it.thing.add() } } }.awaitAll() }.filterNotNull()
                }
            val titles = before.added + added.map { it.thing.title }
            if (added.size == kept.size) {
                step = null
                onAdded(titles)
            } else {
                step = before.copy(suggested = before.suggested - added.toSet(), added = titles)
            }
        }
    }

    private suspend fun entriesOf(
        sentence: String,
        sentTo: SentenceReceiver,
    ): List<SuggestedEntry> =
        repository
            .suggestionsIn(sentence, sentTo)
            .mapNotNull { suggestion -> slots.firstNotNullOfOrNull { it.suggestedOf(suggestion) } }
            .mapIndexed(::SuggestedEntry)
            .ifEmpty { throw SayingFailedException(SayingFailure.NothingFound) }
}
