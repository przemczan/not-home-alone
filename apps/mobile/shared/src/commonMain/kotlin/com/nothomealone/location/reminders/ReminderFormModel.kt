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
import com.nothomealone.location.setup.PhoneSetup
import com.nothomealone.location.sharing.YourLocationMode
import com.nothomealone.location.turnon.TurnOnFor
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
    /** What a reminder about the member still needs; null when nothing is asked for it. */
    val next: ReminderNext? = null,
)

/** What the app opens after a reminder about the member was saved. */
sealed interface ReminderNext {
    /** On a server older than the one location switch: the offer to use their location for their own reminders. */
    data object OfferOwnLocation : ReminderNext

    /** The question before location turns on. The reminder stays set whatever the answer. */
    data class TurnOn(
        val turnOnFor: TurnOnFor.Reminder,
    ) : ReminderNext

    /** Location is on, but this phone doesn't let the app use it: the steps of the permission set-up. */
    data object AllowLocation : ReminderNext
}

/**
 * The reminder's form while it is open and what saves it, for the reminders' screen and for "Remind me at a place" over
 * another module's: it lives in [scope], the view model's or the panel's.
 */
@Stable
class ReminderFormModel(
    private val repository: RemindersRepository,
    private val sending: SendingWithoutSharing,
    private val phone: PhoneSetup,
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

    /**
     * Set, Save or Set again: checks the form, which says what is missing, and closes it once the server took it. With
     * [turnOnNow], "Turn on now" during a pause, it goes on to turning location on.
     */
    fun onSave(
        family: ReminderFamily,
        turnOnNow: Boolean = false,
    ) {
        val open = form ?: return
        if (open.saving || !open.check(family)) return
        open.saving = true
        open.failure = null
        scope.launch {
            try {
                val now = save(open, family) ?: return@launch
                val setNow = open.reminder == null || open.came
                val next = if (now.memberId == family.meId) nextFor(open.reminder, now, family, setNow, turnOnNow) else null
                if (form === open) form = null
                savedChannel.send(ReminderSaved(setNow, next))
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

    /** Asked once, as the reminder starts to need it: one that said so already has its own button for it. */
    private suspend fun nextFor(
        before: Reminder?,
        now: Reminder,
        family: ReminderFamily,
        setNow: Boolean,
        turnOnNow: Boolean,
    ): ReminderNext? {
        val yours = family.yourLocation ?: return null
        val list = repository.reminders.first { it != LoadState.Loading } as? LoadState.Content ?: return null
        if (list.data.ownLocation.blockedBy != null) return null
        val startsWaiting = now.waitsForOwnLocation && before?.waitsForOwnLocation != true
        return when {
            !yours.hasSwitch -> {
                ReminderNext.OfferOwnLocation.takeIf { startsWaiting && sending.canSend }
            }

            // During a pause it only waits for the end, which the form says.
            turnOnNow || (startsWaiting && now.notWorking?.pausedUntil == null) -> {
                ReminderNext.TurnOn(TurnOnFor.Reminder(now.text))
            }

            setNow && yours.mode == YourLocationMode.On && sending.canSend && !phone.read().location -> {
                ReminderNext.AllowLocation
            }

            else -> {
                null
            }
        }
    }
}

/** It can't come as the member's own location isn't used now. */
internal val Reminder.waitsForOwnLocation: Boolean
    get() = notWorking?.reason == ReminderProblem.OwnLocationNotUsed
