package com.nothomealone.location.reminders

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.Reminder
import com.nothomealone.location.data.ReminderChanges
import com.nothomealone.location.data.ReminderProblem
import com.nothomealone.location.data.RemindersRepository
import com.nothomealone.location.phone.SendingWithoutSharing
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.launch

/** A form was saved, and closed. */
data class ReminderSaved(
    /** Set now, new or once more, rather than only changed. */
    val setNow: Boolean,
    /** It is about the member, whose location isn't used for it yet: the app offers to. */
    val offersOwnLocation: Boolean,
)

/**
 * The reminder's form while it is open and what saves it, for the reminders' screen and for "Remind me at a place" over
 * another module's: it lives in [scope], the view model's or the panel's.
 */
@Stable
class ReminderFormModel(
    private val repository: RemindersRepository,
    private val sending: SendingWithoutSharing,
    private val scope: CoroutineScope,
) {
    private val savedChannel = Channel<ReminderSaved>(Channel.BUFFERED)

    val saved: Flow<ReminderSaved> = savedChannel.receiveAsFlow()

    /** The form open; null while none is. */
    var form: ReminderForm? by mutableStateOf(null)
        private set

    fun open(form: ReminderForm) {
        this.form = form
    }

    fun close() {
        form = null
    }

    /** Set, Save or Set again: checks the form, which says what is missing, and closes it once the server took it. */
    fun onSave(family: ReminderFamily) {
        val open = form ?: return
        if (open.saving || !open.check(family)) return
        open.saving = true
        open.failure = null
        scope.launch {
            try {
                val now = save(open, family) ?: return@launch
                val offers = offersOwnLocation(before = open.reminder, now)
                if (form === open) form = null
                savedChannel.send(ReminderSaved(setNow = open.reminder == null || open.came, offersOwnLocation = offers))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                open.failure = exception
            } finally {
                open.saving = false
            }
        }
    }

    private suspend fun save(
        form: ReminderForm,
        family: ReminderFamily,
    ): Reminder? {
        val before = form.reminder ?: return form.draft(family)?.let { repository.add(it) }
        val changes = form.changes(before)
        val changed = if (changes == ReminderChanges()) before else repository.change(before.id, changes)
        return if (form.came) repository.setAgain(before.id) else changed
    }

    /** Once, as the reminder starts to need it: one that said so already has its own button for it. */
    private suspend fun offersOwnLocation(
        before: Reminder?,
        now: Reminder,
    ): Boolean {
        val needs = now.notWorking?.reason == ReminderProblem.OwnLocationNotUsed
        val saidAlready = before?.notWorking?.reason == ReminderProblem.OwnLocationNotUsed
        if (!needs || saidAlready || !sending.canSend) return false
        val list = repository.reminders.first { it != LoadState.Loading }
        return (list as? LoadState.Content)?.data?.ownLocation?.let { it.blockedBy == null } == true
    }
}
