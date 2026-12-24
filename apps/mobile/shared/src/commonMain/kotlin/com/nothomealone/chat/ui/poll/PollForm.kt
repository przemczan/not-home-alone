package com.nothomealone.chat.ui.poll

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.nothomealone.chat.data.NewPoll
import com.nothomealone.chat.data.PollChoice
import com.nothomealone.chat.data.PollKind
import com.nothomealone.chat.data.PollLimits
import kotlinx.datetime.LocalDate

/** What is wrong with a poll's options. */
enum class PollOptionsError { TooFew, Twice }

/** What is open over the poll's form. */
sealed interface PollFormPicker {
    /** The text option at [index], with its words as they are being changed. */
    class Words(
        val index: Int,
        val text: TextFieldState,
    ) : PollFormPicker

    /** Every day of the poll in one calendar. */
    data object Days : PollFormPicker

    /** The day and time at [index], or one more when it is null. */
    data class DayAndTime(
        val index: Int?,
    ) : PollFormPicker
}

/**
 * A new poll being written, with the web form's rules (apps/web/src/surfaces/chat/poll-draft.ts). The chat's view
 * model holds it, so turning the phone keeps it, and its question never goes into saved state.
 */
@Stable
class PollForm {
    val question = TextFieldState()

    /** The line that adds a text option; what is left on it counts once the poll is sent. */
    val newOption = TextFieldState()
    val scroll = ScrollState(initial = 0)

    private val optionsOfKind = mutableStateMapOf<PollKind, List<PollChoice>>()
    private var severalAsSet: Boolean? by mutableStateOf(null)
    private var questionMissing by mutableStateOf(false)
    private var tooFew by mutableStateOf(false)

    /** What was on the line when it was refused; the error goes once it changes. */
    private var refusedOption: String? by mutableStateOf(null)

    var kind by mutableStateOf(PollKind.Text)
        private set

    var picker: PollFormPicker? by mutableStateOf(null)

    var sending by mutableStateOf(false)

    /** The options of the [kind] shown; each kind keeps its own while the member switches. */
    val options: List<PollChoice> get() = optionsOfKind[kind].orEmpty()

    val full: Boolean get() = options.size >= PollLimits.OPTIONS_MAX

    /** Several dates usually suit a member, so date polls allow several choices unless switched off. */
    val several: Boolean get() = severalAsSet ?: (kind != PollKind.Text)

    val hasChanges: Boolean
        get() =
            question.text.isNotBlank() || newOption.text.isNotBlank() || severalAsSet != null ||
                optionsOfKind.values.any { it.isNotEmpty() }

    val needsQuestion: Boolean get() = questionMissing && question.text.isBlank()

    val optionsError: PollOptionsError?
        get() =
            when {
                kind == PollKind.Text && refusedOption != null && refusedOption == typedOption -> PollOptionsError.Twice
                tooFew -> PollOptionsError.TooFew
                else -> null
            }

    private val typedOption: String get() = newOption.text.toString().trim()

    fun onKind(next: PollKind) {
        kind = next
        tooFew = false
    }

    fun onSeveral(allowed: Boolean) {
        severalAsSet = allowed
    }

    /** Adds what is typed on the line; false, with an error, for an option already in the poll. */
    fun addText(text: String): Boolean {
        val choice = PollChoice.Words(text.trim())
        if (isTaken(choice)) {
            refusedOption = choice.text
            return false
        }
        keep(options + choice)
        return true
    }

    fun openOption(index: Int) {
        picker =
            when (val choice = options[index]) {
                is PollChoice.Words -> PollFormPicker.Words(index, TextFieldState(choice.text))
                is PollChoice.Day -> PollFormPicker.Days
                is PollChoice.DayAndTime -> PollFormPicker.DayAndTime(index)
            }
    }

    /** Whether [choice] is in the poll already, as the server compares them, but for the option at [except] itself. */
    fun isTaken(
        choice: PollChoice,
        except: Int? = null,
    ): Boolean = options.withIndex().any { (index, other) -> index != except && other.comparable == choice.comparable }

    /** The option at [index] reads [text] now; left without any, it goes. */
    fun setText(
        index: Int,
        text: String,
    ) {
        val words = text.trim()
        if (words.isEmpty()) {
            remove(index)
        } else {
            keep(options.mapIndexed { at, choice -> if (at == index) PollChoice.Words(words) else choice })
        }
    }

    fun setDays(days: Set<LocalDate>) = keep(days.sorted().map(PollChoice::Day))

    /** Puts [choice] in the place of the one at [index], or adds it, in time order. */
    fun setDayAndTime(
        index: Int?,
        choice: PollChoice.DayAndTime,
    ) = keep(
        (options.filterIndexed { at, _ -> at != index } + choice).filterIsInstance<PollChoice.DayAndTime>().sortedBy { it.clock },
    )

    fun remove(index: Int) = keep(options.filterIndexed { at, _ -> at != index })

    /** The poll to send, or null, with what is wrong said in the form. */
    fun checked(): NewPoll? {
        val typed = typedOption
        // One refused is all that is wrong with the options.
        val allTaken = kind != PollKind.Text || full || typed.isEmpty() || addText(typed).also { if (it) newOption.clearText() }
        questionMissing = question.text.isBlank()
        tooFew = allTaken && options.size < PollLimits.OPTIONS_MIN
        if (!allTaken || questionMissing || tooFew) return null
        return NewPoll(question.text.toString().trim(), kind, several, options)
    }

    private fun keep(changed: List<PollChoice>) {
        optionsOfKind[kind] = changed
        tooFew = false
    }

    private val PollChoice.comparable: PollChoice get() = if (this is PollChoice.Words) copy(text = text.lowercase()) else this
}
