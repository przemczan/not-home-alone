package com.nothomealone.chat.ui.poll

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.Poll
import com.nothomealone.chat.data.PollChoice
import com.nothomealone.chat.data.PollOption
import com.nothomealone.modules.NewEventRequest
import com.nothomealone.modules.NewEventSlot
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.SnackbarHostState

/** Whether the poll ended on a date, or on several, which can become an event. */
internal val Poll.givesDate: Boolean get() = winners.any { it.choice.eventStart != null }

private val PollChoice.eventStart: NewEventRequest.Start?
    get() =
        when (this) {
            is PollChoice.Words -> null
            is PollChoice.Day -> NewEventRequest.Start.Day(date)
            is PollChoice.DayAndTime -> NewEventRequest.Start.DayAndTime(clock)
        }

/**
 * The new event form opened from a poll. It is held as it was opened, so neither a change of the poll nor of the
 * modules fills it in again or closes it.
 */
data class OpenedPollEvent(
    val form: NewEventSlot,
    val request: NewEventRequest,
)

/** "Make an event" of a chat's polls. */
internal class PollEvent(
    /** The form another module offers now; null hides the act. */
    val offered: NewEventSlot? = null,
    /** Opens the form with the poll's question and the date of one of its options. */
    val onMake: (Message, PollOption) -> Unit = { _, _ -> },
    /** The open form in the chat's dock, then the event it saved. */
    val panel: DockPanel? = null,
)

/**
 * "Make an event" as the module [offered] it does, [opened] while its form is open and [onOpened] as that changes.
 *
 * Saved state holds only the ids of the poll's message and of the option, never the question or the date. When the
 * app was ended meanwhile, the form is filled in again from them once the chat's [messages] are loaded; without the
 * poll among them it stays closed.
 */
@Composable
internal fun rememberPollEvent(
    offered: NewEventSlot?,
    opened: OpenedPollEvent?,
    onOpened: (OpenedPollEvent?) -> Unit,
    messages: List<Message>?,
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
): PollEvent {
    var messageId by rememberSaveable { mutableStateOf<String?>(null) }
    var optionId by rememberSaveable { mutableStateOf<String?>(null) }

    fun close() {
        messageId = null
        optionId = null
        onOpened(null)
    }

    fun make(
        form: NewEventSlot,
        message: Message,
        option: PollOption,
    ) {
        val start = option.choice.eventStart ?: return
        messageId = message.id
        optionId = option.id
        onOpened(OpenedPollEvent(form, NewEventRequest(message.text, start)))
    }

    val lost = opened == null && messageId != null
    LaunchedEffect(lost, messages, offered) {
        if (!lost || messages == null || offered == null) return@LaunchedEffect
        val message = messages.firstOrNull { it.id == messageId }
        val option = message?.poll?.options?.firstOrNull { it.id == optionId }
        if (message == null || option == null) close() else make(offered, message, option)
    }
    return PollEvent(
        offered = offered,
        onMake = { message, option -> offered?.let { make(it, message, option) } },
        panel = opened?.let { it.form.form(it.request, navigator, snackbar, ::close) },
    )
}
